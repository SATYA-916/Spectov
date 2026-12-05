import { WorkflowExecution } from '../../types';
import { PaymentInvestigationView } from './PaymentInvestigationView';
import { ProductComparisonView } from './ProductComparisonView';
import { SalesReportView } from './SalesReportView';
import { DelayedOrdersView } from './DelayedOrdersView';
import { RefundExecutionView } from './RefundExecutionView';
import { GenericResultsView } from './GenericResultsView';

export function DynamicDashboardRenderer({
  workflow,
  onRetryRefundAsManager,
}: {
  workflow: WorkflowExecution;
  onRetryRefundAsManager?: () => void;
}) {
  if (workflow.status === 'awaiting_confirmation' && workflow.dynamicView === 'refund_execution') {
    return null; // Confirmation panel handles staging before execution
  }

  switch (workflow.dynamicView) {
    case 'payment_investigation':
      return <PaymentInvestigationView workflow={workflow} />;
    case 'product_comparison':
      return <ProductComparisonView workflow={workflow} />;
    case 'sales_report':
      return <SalesReportView workflow={workflow} />;
    case 'delayed_orders':
      return <DelayedOrdersView workflow={workflow} />;
    case 'refund_execution':
      return <RefundExecutionView workflow={workflow} onRetryAsManager={onRetryRefundAsManager} />;
    case 'generic_results':
      return <GenericResultsView workflow={workflow} />;
    default:
      return null;
  }
}
