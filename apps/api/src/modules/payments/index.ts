/**
 * Public interface of the Payments module.
 * Other modules may import only from this file. Everything in domain/, application/,
 * infrastructure/ and api/ is private, and the boundary lint rule fails the build if
 * another module reaches into it.
 */
export { PaymentsModule } from './payments.module.js';
export { OrderPayments, type OpenPaymentInput } from './application/order-payments.js';
export {
  PAYMENT_METHODS,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
} from './domain/payment.js';
