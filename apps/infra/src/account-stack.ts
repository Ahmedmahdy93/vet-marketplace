import {
  aws_budgets as budgets,
  aws_ecr as ecr,
  aws_iam as iam,
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { EDGE_REGION, GITHUB_REPOSITORY } from './config.js';

export interface AccountStackProps extends StackProps {
  readonly alertEmail: string | undefined;
  readonly monthlyBudgetUsd: number;
}

/**
 * Once per AWS account: the image repositories, the role GitHub Actions assumes to deploy (no
 * long-lived keys: OpenID Connect, limited to this repository's main branch, release tags and
 * deployment environments), and a monthly cost budget that mails the owner.
 */
export class AccountStack extends Stack {
  constructor(scope: Construct, id: string, props: AccountStackProps) {
    super(scope, id, props);

    const repositories = ['api', 'db-migrate', 'metabase', 'web'].map(
      (name) =>
        new ecr.Repository(this, `${name}Repository`, {
          repositoryName: `vet/${name}`,
          imageScanOnPush: true,
          imageTagMutability: ecr.TagMutability.IMMUTABLE,
          removalPolicy: RemovalPolicy.RETAIN,
          lifecycleRules: [
            { tagStatus: ecr.TagStatus.UNTAGGED, maxImageAge: Duration.days(7) },
            { maxImageCount: 50 },
          ],
        }),
    );

    const github = new iam.OpenIdConnectProvider(this, 'GithubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });
    const deployRole = new iam.Role(this, 'DeployRole', {
      roleName: 'vet-github-deploy',
      description: 'Assumed by GitHub Actions of the marketplace repository to build and deploy',
      maxSessionDuration: Duration.hours(2),
      assumedBy: new iam.OpenIdConnectPrincipal(github, {
        StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
        StringLike: {
          'token.actions.githubusercontent.com:sub': [
            `repo:${GITHUB_REPOSITORY}:ref:refs/heads/main`,
            `repo:${GITHUB_REPOSITORY}:ref:refs/tags/v*`,
            `repo:${GITHUB_REPOSITORY}:environment:staging`,
            `repo:${GITHUB_REPOSITORY}:environment:production`,
          ],
        },
      }),
    });
    // CDK deploys through the roles `cdk bootstrap` created; the deploy role only assumes them.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      }),
    );
    for (const repository of repositories) repository.grantPullPush(deployRole);
    // The deploy script runs the migration tasks and reads their logs and the stack outputs.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ecs:RunTask'],
        resources: [`arn:aws:ecs:*:${this.account}:task-definition/vet-*:*`],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ecs:DescribeTasks', 'ecs:StopTask'],
        resources: [`arn:aws:ecs:*:${this.account}:task/vet-*/*`],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['iam:PassRole'],
        resources: [`arn:aws:iam::${this.account}:role/vet-*`],
        conditions: { StringEquals: { 'iam:PassedToService': 'ecs-tasks.amazonaws.com' } },
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:GetLogEvents', 'logs:FilterLogEvents', 'logs:DescribeLogStreams'],
        resources: [`arn:aws:logs:*:${this.account}:log-group:/vet/*`],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:DescribeLogGroups', 'cloudformation:DescribeStacks'],
        resources: ['*'],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter', 'ssm:PutParameter'],
        resources: [`arn:aws:ssm:*:${this.account}:parameter/vet/*`],
      }),
    );
    // The edge stacks (CloudFront, the web firewall) deploy in us-east-1 through CloudFormation
    // with this role's own credentials, not through bootstrap roles: the account holds no CDK
    // bootstrap outside its Region. So the role manages those resources itself, there only.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'EdgeStacks',
        actions: ['cloudformation:*'],
        resources: [`arn:aws:cloudformation:${EDGE_REGION}:${this.account}:stack/vet-*-edge/*`],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'EdgeResources',
        actions: [
          'cloudfront:*',
          'wafv2:*',
          'acm:*',
          'logs:*',
          'route53:ChangeResourceRecordSets',
          'route53:GetChange',
          'route53:GetHostedZone',
          'route53:ListHostedZones',
          'route53:ListResourceRecordSets',
        ],
        resources: ['*'],
        conditions: { StringEquals: { 'aws:RequestedRegion': EDGE_REGION } },
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'EdgeLoggingRole',
        actions: ['iam:CreateServiceLinkedRole'],
        resources: [`arn:aws:iam::${this.account}:role/aws-service-role/wafv2.amazonaws.com/*`],
        conditions: { StringEquals: { 'iam:AWSServiceName': 'wafv2.amazonaws.com' } },
      }),
    );

    if (props.alertEmail !== undefined) {
      const subscribers = [{ subscriptionType: 'EMAIL', address: props.alertEmail }];
      new budgets.CfnBudget(this, 'MonthlyBudget', {
        budget: {
          budgetName: 'vet-marketplace-monthly',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: props.monthlyBudgetUsd, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 80,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
          {
            notification: {
              notificationType: 'FORECASTED',
              comparisonOperator: 'GREATER_THAN',
              threshold: 100,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
        ],
      });
    }

    new CfnOutput(this, 'DeployRoleArn', { value: deployRole.roleArn });
    for (const repository of repositories) {
      new CfnOutput(this, `${repository.node.id}Uri`, { value: repository.repositoryUri });
    }
  }
}
