# The migration runner image: Liquibase 5, the PostgreSQL driver, every changelog and the runner.
# CI builds it tagged like the API image; locally, Docker Compose runs it under the `tools` profile.
FROM public.ecr.aws/liquibase/liquibase:5.0.4

# Liquibase 5 ships no database drivers; pin the PostgreSQL JDBC driver.
ADD --chmod=644 https://repo1.maven.org/maven2/org/postgresql/postgresql/42.7.15/postgresql-42.7.15.jar /liquibase/lib/postgresql.jar

# Node runs bin/db.js on AWS, where the task applies every module in order in one go. Only the
# binary is copied; the image is Ubuntu, which has the C++ runtime it links against.
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends libstdc++6 \
  && rm -rf /var/lib/apt/lists/*
COPY --from=public.ecr.aws/docker/library/node:26-bookworm-slim /usr/local/bin/node /usr/local/bin/node
# The Amazon RDS certificate bundle, so the runner verifies the database's certificate (DB_SSL_ROOT_CERT).
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /changelogs/rds-global-bundle.pem
USER liquibase

WORKDIR /changelogs
COPY bootstrap ./bootstrap
COPY modules ./modules
COPY bin ./bin

# The entrypoint is Liquibase itself. Locally `bin/db.js` drives it from the host with
# DB_RUNNER=docker (compose mounts the changelogs over the copies above). On AWS the task
# definitions override the entrypoint with `node bin/db.js bootstrap|migrate-modules`.
ENTRYPOINT ["liquibase"]
