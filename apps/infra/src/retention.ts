import { aws_logs as logs } from 'aws-cdk-lib';

export function logRetention(days: 30 | 90): logs.RetentionDays {
  return days === 30 ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.THREE_MONTHS;
}
