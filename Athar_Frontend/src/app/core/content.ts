import { SegmentName } from './models';

export interface SegmentInfo {
  blurb: string;
  action: string;
  recTitle: string;
  recDesc: string;
  actionShort: string;
  modalButton: string;
  priority: 'High' | 'Medium';
  plan: { title: string; steps: string[]; measure: string };
  css: string;
  color: string;
}

export const SEGMENT_INFO: Record<SegmentName, SegmentInfo> = {
  Champions: {
    blurb: 'Champions order often, bought recently and spend the most. Reward them with early access and measure repeat orders and revenue per customer.',
    action: 'Reward with VIP early access.',
    recTitle: 'Launch VIP early access',
    recDesc: 'Give frequent, high-spending Champions early access to new products.',
    actionShort: 'VIP early access and rewards',
    modalButton: 'Review VIP action',
    priority: 'High',
    plan: { title: 'VIP early access', steps: ['Check marketing consent.', 'Prepare early access and a reward.', 'Test against a holdout group.'], measure: 'Measure repeat orders, retention and net revenue.' },
    css: 'champions',
    color: '#1f8fd6',
  },
  Loyal: {
    blurb: 'Loyal customers place repeat orders. Test points or relevant bundles and track order frequency and spend.',
    action: 'Offer points on repeat purchases.',
    recTitle: 'Add loyalty points and upsell',
    recDesc: 'Reward Loyal customers for repeat orders with points or relevant bundles.',
    actionShort: 'Loyalty points and upsell',
    modalButton: 'Review loyalty action',
    priority: 'Medium',
    plan: { title: 'Loyalty points and upsell', steps: ['Reward repeat purchases.', 'Offer relevant bundles.', 'Test against a holdout group.'], measure: 'Track order frequency, spend and reward cost.' },
    css: 'loyal',
    color: '#44c4a1',
  },
  'At Risk': {
    blurb: 'At Risk customers bought relatively recently but order less often and spend less. Test a starter bundle to encourage another purchase. Track repeat purchase and average order value.',
    action: 'Test a starter bundle.',
    recTitle: 'Test a starter bundle',
    recDesc: 'Encourage another purchase from customers who order less often and spend less.',
    actionShort: 'Starter bundle test',
    modalButton: 'View all recommendations',
    priority: 'Medium',
    plan: { title: 'Starter bundle test', steps: ['Choose a low-risk starter bundle.', 'Offer it to a small group.', 'Compare against a holdout group.'], measure: 'Track repeat purchase and average order value.' },
    css: 'at-risk',
    color: '#f2a63b',
  },
  Lost: {
    blurb: "Lost customers haven't ordered in a long time. Test a win-back offer with customers who gave consent. Track reactivation and net revenue after discounts.",
    action: 'Send a targeted win-back offer.',
    recTitle: 'Send a win-back offer',
    recDesc: "Test a win-back offer with Lost customers who haven't ordered in a long time.",
    actionShort: 'Win-back email with a discount',
    modalButton: 'View recommendations',
    priority: 'High',
    plan: { title: 'Win-back offer', steps: ['Check consent and exclude recent purchasers.', 'Test a win-back offer.', 'Compare reactivation with a holdout group.'], measure: 'Measure net revenue after discounts.' },
    css: 'lost',
    color: '#e5486b',
  },
};
