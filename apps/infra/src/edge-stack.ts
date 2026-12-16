import {
  Annotations,
  ArnFormat,
  aws_certificatemanager as acm,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_logs as logs,
  aws_route53 as route53,
  aws_route53_targets as targets,
  aws_s3 as s3,
  aws_wafv2 as wafv2,
  CfnOutput,
  Duration,
  LegacyStackSynthesizer,
  RemovalPolicy,
  Stack,
  type StackProps,
  Token,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import {
  type DomainConfig,
  EDGE_REGION,
  type EnvironmentConfig,
  type MetabaseConfig,
  POSTHOG_EU,
  type PostHogConfig,
  PUBLIC_FILES_PREFIX,
  uploadsBucketName,
} from './config.js';
import { logRetention } from './retention.js';

export interface EdgeStackProps extends StackProps {
  readonly config: EnvironmentConfig;
  readonly domain: DomainConfig;
}

/** Requests from one address in five minutes before the firewall answers 429, all routes together. */
const REQUEST_LIMIT = 2_000;
/** The same for sign-in, sign-up, refresh and the other `/v1/auth/*` routes. */
const AUTH_REQUEST_LIMIT = 100;
const RATE_WINDOW_SECONDS = 300;
const RETRY_AFTER_SECONDS = 60;

/**
 * The body of the firewall's 429, in the shape of the API's problem details (`ProblemDetails` in
 * @vet/contracts) so clients branch on `code` as for any other error. It is static, so it carries
 * the default language and no request id; the web app shows its own message for a 429 anyway.
 */
const RATE_LIMITED_BODY = JSON.stringify({
  type: '/problems/common.rate_limited',
  title: 'طلبات كثيرة',
  status: 429,
  detail: `أرسلت طلبات كثيرة في وقت قصير. حاول مرة أخرى بعد ${String(RETRY_AFTER_SECONDS)} ثانية. / You sent too many requests in a short time. Try again in ${String(RETRY_AFTER_SECONDS)} seconds.`,
  code: 'common.rate_limited',
  params: { retryAfterSeconds: RETRY_AFTER_SECONDS },
});

/** The statuses CloudFront can hold in its cache; none of them is kept here (minimum TTL 0). */
const ERROR_STATUSES = [400, 403, 404, 405, 414, 416, 500, 501, 502, 503, 504];

/**
 * The edge of one environment, in us-east-1 as CloudFront wants it: the web firewall, one
 * distribution serving the web app and the API from the load balancer's own host name (every
 * viewer header, the Host header included, goes through, so the load balancer still routes by
 * host) and product images straight from the uploads bucket, the certificate for the two public
 * names, and their DNS records. Nothing is cached unless the origin says so: the API marks what
 * may be shared, the web app's hashed assets and the images carry long lifetimes.
 */
export class EdgeStack extends Stack {
  readonly distribution: cloudfront.Distribution;
  /** PostHog's relay, where the environment has a PostHog project (production). */
  readonly analyticsRelay: cloudfront.Distribution | undefined;
  /** Metabase's front door, where the environment runs Metabase (production). */
  readonly dashboards: cloudfront.Distribution | undefined;

  constructor(scope: Construct, id: string, props: EdgeStackProps) {
    super(scope, id, {
      // Deployed with the deploy role's own credentials and an inline template: the account holds
      // no CDK bootstrap outside its Region, and this stack has nothing to upload.
      synthesizer: new LegacyStackSynthesizer(),
      ...props,
    });
    const { config, domain } = props;
    if (Token.isUnresolved(this.region) || this.region !== EDGE_REGION) {
      throw new Error(
        `The edge stack lives in ${EDGE_REGION}: CloudFront certificates and web ACLs go there`,
      );
    }
    const { apiHostName, webHostName, originHostName } = domain;

    const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: domain.hostedZoneId,
      zoneName: domain.hostedZoneName,
    });
    const certificate = new acm.Certificate(this, 'Certificate', {
      domainName: webHostName,
      subjectAlternativeNames: [apiHostName],
      validation: acm.CertificateValidation.fromDns(zone),
    });

    const webAcl = this.webAcl(config);

    const loadBalancer = new origins.HttpOrigin(originHostName, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      originSslProtocols: [cloudfront.OriginSslPolicy.TLS_V1_2],
      readTimeout: Duration.seconds(60),
      keepaliveTimeout: Duration.seconds(60),
    });
    // The bucket lives in the environment's Region; its name is fixed, so no reference crosses
    // Regions. The data stack's bucket policy lets this account's distributions read the prefix.
    const uploads = s3.Bucket.fromBucketAttributes(this, 'UploadsBucket', {
      bucketName: uploadsBucketName(config.name, this.account),
      region: config.region,
    });
    const images = origins.S3BucketOrigin.withOriginAccessControl(uploads, {
      originAccessLevels: [cloudfront.AccessLevel.READ],
    });
    Annotations.of(this).acknowledgeWarning(
      '@aws-cdk/aws-cloudfront-origins:updateImportedBucketPolicyOac',
      'The data stack grants CloudFront read access to the public prefix of the uploads bucket',
    );

    // Public catalog routes: the key is the whole query string (lang included), never a header or
    // cookie; with a minimum TTL of 0 only responses the API marks shareable stay, for as long as
    // it says. Responses chosen by Accept-Language are `private` and go through every time.
    const catalogCache = new cloudfront.CachePolicy(this, 'CatalogCachePolicy', {
      cachePolicyName: `vet-${config.name}-catalog`,
      comment: 'Public catalog routes: keyed by query string; the API decides what is shared',
      minTtl: Duration.seconds(0),
      defaultTtl: Duration.seconds(0),
      maxTtl: Duration.hours(1),
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
      headerBehavior: cloudfront.CacheHeaderBehavior.none(),
      cookieBehavior: cloudfront.CacheCookieBehavior.none(),
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });
    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(this, 'ResponseHeaders', {
      responseHeadersPolicyName: `vet-${config.name}`,
      comment: 'HSTS for every response; the apps set their other security headers themselves',
      securityHeadersBehavior: {
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: false },
      },
    });

    const viewerProtocolPolicy = cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS;
    const uncached: cloudfront.BehaviorOptions = {
      origin: loadBalancer,
      viewerProtocolPolicy,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
      responseHeadersPolicy,
      compress: true,
    };
    this.distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: `vet ${config.name}: ${webHostName} and ${apiHostName}`,
      domainNames: [webHostName, apiHostName],
      certificate,
      webAclId: webAcl.attrArn,
      defaultBehavior: uncached,
      additionalBehaviors: {
        '/v1/catalog/*': {
          ...uncached,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachePolicy: catalogCache,
        },
        // Next.js names these by content hash and marks them immutable.
        '/_next/static/*': {
          origin: loadBalancer,
          viewerProtocolPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy,
          compress: true,
        },
        [`/${PUBLIC_FILES_PREFIX}/*`]: {
          origin: images,
          viewerProtocolPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy,
          compress: true,
        },
      },
      errorResponses: ERROR_STATUSES.map((httpStatus) => ({
        httpStatus,
        ttl: Duration.seconds(0),
      })),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      enableIpv6: true,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    });

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution));
    for (const [recordId, recordName] of [
      ['WebRecord', webHostName],
      ['ApiRecord', apiHostName],
    ] as const) {
      new route53.ARecord(this, recordId, { zone, recordName, target });
      new route53.AaaaRecord(this, `${recordId}Ipv6`, { zone, recordName, target });
    }

    this.analyticsRelay =
      config.postHog === undefined ? undefined : this.postHogRelay(config, config.postHog, zone);
    this.dashboards =
      config.metabase === undefined
        ? undefined
        : this.dashboardsDistribution(
            config,
            config.metabase,
            zone,
            loadBalancer,
            responseHeadersPolicy,
          );

    new CfnOutput(this, 'DistributionId', { value: this.distribution.distributionId });
    new CfnOutput(this, 'DistributionDomainName', {
      value: this.distribution.distributionDomainName,
    });
    new CfnOutput(this, 'WebAclArn', { value: webAcl.attrArn });
  }

  /**
   * PostHog's relay (architecture doc, "Analytics": a separate CloudFront distribution on a
   * neutral subdomain proxies eu.i.posthog.com and eu-assets.i.posthog.com, as in PostHog's guide,
   * with no web ACL). The browser sends its events here, on the site's own domain, after the
   * visitor accepted analytics; everything but the Host header goes on to PostHog, nothing is
   * cached but PostHog's static files. PostHog's project discards the visitors' IP addresses.
   */
  private postHogRelay(
    config: EnvironmentConfig,
    postHog: PostHogConfig,
    zone: route53.IHostedZone,
  ): cloudfront.Distribution {
    const { relayHostName } = postHog;
    const certificate = new acm.Certificate(this, 'AnalyticsRelayCertificate', {
      domainName: relayHostName,
      validation: acm.CertificateValidation.fromDns(zone),
    });
    const postHogOrigin = (host: string) =>
      new origins.HttpOrigin(host, {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        originSslProtocols: [cloudfront.OriginSslPolicy.TLS_V1_2],
      });
    const viewerProtocolPolicy = cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS;
    const relay = new cloudfront.Distribution(this, 'AnalyticsRelay', {
      comment: `vet ${config.name}: ${relayHostName} relays PostHog's EU cloud`,
      domainNames: [relayHostName],
      certificate,
      defaultBehavior: {
        origin: postHogOrigin(POSTHOG_EU.ingestHost),
        viewerProtocolPolicy,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        compress: true,
      },
      additionalBehaviors: {
        '/static/*': {
          origin: postHogOrigin(POSTHOG_EU.assetsHost),
          viewerProtocolPolicy,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          compress: true,
        },
      },
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      enableIpv6: true,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    });
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(relay));
    new route53.ARecord(this, 'AnalyticsRelayRecord', { zone, recordName: relayHostName, target });
    new route53.AaaaRecord(this, 'AnalyticsRelayRecordIpv6', {
      zone,
      recordName: relayHostName,
      target,
    });
    new CfnOutput(this, 'AnalyticsRelayDomainName', { value: relay.distributionDomainName });
    return relay;
  }

  /**
   * Metabase's front door (architecture doc, "Infrastructure": Metabase behind the load balancer on
   * its own host name). The load balancer answers only CloudFront, so Metabase's name has a
   * distribution too: every viewer header goes to the load balancer's own name, which routes the
   * host name to Metabase after the Google sign-in, and nothing is cached. It has no web ACL: the
   * main one's managed rules would refuse the SQL staff write in Metabase, and nobody gets past the
   * load balancer's sign-in without a Google account (with a staff domain, of that domain).
   */
  private dashboardsDistribution(
    config: EnvironmentConfig,
    metabase: MetabaseConfig,
    zone: route53.IHostedZone,
    loadBalancer: origins.HttpOrigin,
    responseHeadersPolicy: cloudfront.IResponseHeadersPolicy,
  ): cloudfront.Distribution {
    const { hostName } = metabase;
    const certificate = new acm.Certificate(this, 'DashboardsCertificate', {
      domainName: hostName,
      validation: acm.CertificateValidation.fromDns(zone),
    });
    const dashboards = new cloudfront.Distribution(this, 'Dashboards', {
      comment: `vet ${config.name}: ${hostName}, Metabase behind the staff sign-in`,
      domainNames: [hostName],
      certificate,
      defaultBehavior: {
        origin: loadBalancer,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
        responseHeadersPolicy,
        compress: true,
      },
      errorResponses: ERROR_STATUSES.map((httpStatus) => ({
        httpStatus,
        ttl: Duration.seconds(0),
      })),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      enableIpv6: true,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
    });
    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(dashboards));
    new route53.ARecord(this, 'DashboardsRecord', { zone, recordName: hostName, target });
    new route53.AaaaRecord(this, 'DashboardsRecordIpv6', { zone, recordName: hostName, target });
    new CfnOutput(this, 'DashboardsDomainName', { value: dashboards.distributionDomainName });
    return dashboards;
  }

  /**
   * The web firewall: AWS's reputation, common and known-bad-input rule groups, then two
   * rate limits per address, which answer a custom 429 in the API's error shape with
   * `Retry-After`. Blocked and counted requests are logged (with the authorization and cookie
   * headers redacted); allowed ones are not.
   */
  private webAcl(config: EnvironmentConfig): wafv2.CfnWebACL {
    const visibility = (metricName: string): wafv2.CfnWebACL.VisibilityConfigProperty => ({
      sampledRequestsEnabled: true,
      cloudWatchMetricsEnabled: true,
      metricName,
    });
    const managed = (
      priority: number,
      name: string,
      countedRules: readonly string[] = [],
    ): wafv2.CfnWebACL.RuleProperty => ({
      name,
      priority,
      overrideAction: { none: {} },
      statement: {
        managedRuleGroupStatement: {
          vendorName: 'AWS',
          name,
          ...(countedRules.length > 0 && {
            ruleActionOverrides: countedRules.map((rule) => ({
              name: rule,
              actionToUse: { count: {} },
            })),
          }),
        },
      },
      visibilityConfig: visibility(name),
    });
    const pathStartsWith = (prefix: string): wafv2.CfnWebACL.StatementProperty => ({
      byteMatchStatement: {
        fieldToMatch: { uriPath: {} },
        positionalConstraint: 'STARTS_WITH',
        searchString: prefix,
        textTransformations: [{ priority: 0, type: 'NONE' }],
      },
    });
    const rateLimit = (
      priority: number,
      name: string,
      limit: number,
      scopeDownStatement: wafv2.CfnWebACL.StatementProperty,
    ): wafv2.CfnWebACL.RuleProperty => ({
      name,
      priority,
      statement: {
        rateBasedStatement: {
          limit,
          evaluationWindowSec: RATE_WINDOW_SECONDS,
          aggregateKeyType: 'IP',
          scopeDownStatement,
        },
      },
      action: {
        block: {
          customResponse: {
            responseCode: 429,
            customResponseBodyKey: 'rateLimited',
            responseHeaders: [
              { name: 'Retry-After', value: String(RETRY_AFTER_SECONDS) },
              { name: 'Content-Language', value: 'ar' },
            ],
          },
        },
      },
      visibilityConfig: visibility(name),
    });

    const webAcl = new wafv2.CfnWebACL(this, 'WebAcl', {
      name: `vet-${config.name}`,
      description: `vet ${config.name}: the web app and the API`,
      scope: 'CLOUDFRONT',
      defaultAction: { allow: {} },
      visibilityConfig: visibility(`vet-${config.name}`),
      customResponseBodies: {
        rateLimited: { contentType: 'APPLICATION_JSON', content: RATE_LIMITED_BODY },
      },
      rules: [
        managed(1, 'AWSManagedRulesAmazonIpReputationList'),
        // Bodies over 8 KB are legitimate here (product editors post translations), so that
        // rule only counts; everything else in the group blocks.
        managed(2, 'AWSManagedRulesCommonRuleSet', ['SizeRestrictions_BODY']),
        managed(3, 'AWSManagedRulesKnownBadInputsRuleSet'),
        rateLimit(4, 'AuthRequestFlood', AUTH_REQUEST_LIMIT, pathStartsWith('/v1/auth/')),
        // Pages and API calls count; the hashed assets and images a page loads do not.
        rateLimit(5, 'RequestFlood', REQUEST_LIMIT, {
          notStatement: {
            statement: {
              orStatement: {
                statements: [
                  pathStartsWith('/_next/static/'),
                  pathStartsWith(`/${PUBLIC_FILES_PREFIX}/`),
                ],
              },
            },
          },
        }),
      ],
    });

    const logGroup = new logs.LogGroup(this, 'FirewallLogs', {
      // WAF accepts only log groups named this way.
      logGroupName: `aws-waf-logs-vet-${config.name}`,
      retention: logRetention(config.logRetentionDays),
      removalPolicy: RemovalPolicy.DESTROY,
    });
    new wafv2.CfnLoggingConfiguration(this, 'FirewallLogging', {
      resourceArn: webAcl.attrArn,
      // The log group's own ARN ends in `:*`, which WAF refuses.
      logDestinationConfigs: [
        this.formatArn({
          service: 'logs',
          resource: 'log-group',
          resourceName: logGroup.logGroupName,
          arnFormat: ArnFormat.COLON_RESOURCE_NAME,
        }),
      ],
      // These two properties are untyped in CloudFormation's schema, hence the capitalised keys.
      redactedFields: [
        { singleHeader: { Name: 'authorization' } },
        { singleHeader: { Name: 'cookie' } },
      ],
      loggingFilter: {
        DefaultBehavior: 'DROP',
        Filters: [
          {
            Behavior: 'KEEP',
            Requirement: 'MEETS_ANY',
            Conditions: [
              { ActionCondition: { Action: 'BLOCK' } },
              { ActionCondition: { Action: 'COUNT' } },
            ],
          },
        ],
      },
    });
    return webAcl;
  }
}
