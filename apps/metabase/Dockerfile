# Metabase for the owner metrics (apps/metabase/README.md). CI copies this pinned image into the
# vet/metabase repository in ECR, so ECS never pulls from Docker Hub and every deploy of a commit
# runs the same image. The upstream image already trusts the RDS certificate bundle and keeps it at
# /app/certs/rds-combined-ca-bundle.pem, which the settings database and the reports connection
# use with verify-full.
#
# Upgrade within a week of each Metabase security release: change the tag and the digest together
# (the multi-platform index's digest: docker buildx imagetools inspect metabase/metabase:<tag>).
FROM metabase/metabase:v0.64.12@sha256:787c5019983e24fb587147998db3c121009741bca8a82bc6400639ceb76656bb
