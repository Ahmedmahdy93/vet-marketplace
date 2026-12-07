#!/bin/sh
# Runs inside LocalStack once S3 is up (docker-compose mounts this folder as a ready hook):
# the local uploads bucket, with CORS open so the web app on any local port can POST to it.
set -e
awslocal s3api head-bucket --bucket vet-uploads-local 2>/dev/null || awslocal s3 mb s3://vet-uploads-local
awslocal s3api put-bucket-cors --bucket vet-uploads-local --cors-configuration '{
  "CORSRules": [
    { "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "POST"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 300 }
  ]
}'
