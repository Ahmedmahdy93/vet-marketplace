# The migration runner image: Liquibase 5, the PostgreSQL driver and every changelog.
# CI builds it tagged like the API image; locally, Docker Compose runs it under the `tools` profile.
FROM liquibase/liquibase:5.0.4

# Liquibase 5 ships no database drivers; pin the PostgreSQL JDBC driver.
ADD --chmod=644 https://repo1.maven.org/maven2/org/postgresql/postgresql/42.7.15/postgresql-42.7.15.jar /liquibase/lib/postgresql.jar

WORKDIR /changelogs
COPY bootstrap ./bootstrap
COPY modules ./modules

# The entrypoint is Liquibase itself. `bin/db.js` drives it from the host with DB_RUNNER=docker
# (compose mounts the changelogs over the copies above); deploys will run it per module from the deploy job.
ENTRYPOINT ["liquibase"]
