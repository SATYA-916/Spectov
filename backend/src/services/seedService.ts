import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Customer } from '../models/Customer.js';
import { Product } from '../models/Product.js';
import { Order, IOrderItem } from '../models/Order.js';
import { Transaction } from '../models/Transaction.js';
import { WorkflowExecution } from '../models/WorkflowExecution.js';
import { AuditLog } from '../models/AuditLog.js';

// Deterministic PRNG so synthetic data is consistent across runs
function createRng(seed = 202605) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const FIRST_NAMES = [
  'Aarav', 'Priya', 'Rohan', 'Ananya', 'Vikram', 'Neha', 'Siddharth', 'Kavya', 'Arjun', 'Meera',
  'Karan', 'Divya', 'Aditya', 'Sneha', 'Nikhil', 'Ishita', 'Rahul', 'Pooja', 'Varun', 'Shruti',
];

const LAST_NAMES = [
  'Mehta', 'Sharma', 'Kulkarni', 'Nair', 'Patel', 'Reddy', 'Iyer', 'Verma', 'Joshi', 'Kapoor',
  'Desai', 'Bansal', 'Chatterjee', 'Malhotra', 'Rao', 'Gupta', 'Menon', 'Sinha', 'Chopra', 'Saxena',
];

const COMPANIES = [
  'Kiteworks Logistics', 'Indus Cloud Systems', 'Deccan FinTech', 'Sahyadri Manufacturing',
  'Vanguard Retail India', 'Narmada BioLabs', 'Aether Telecom', 'Crestline Healthcare',
  'Banyan Analytics', 'Horizon Supply Chain', 'Apex Mobility', 'Solstice Energy',
  'Meridian AgroTech', 'ZestPay Solutions', 'BluePeak Infrastructure', 'Trident Aerospace',
  'NorthStar Commerce', 'Vertex Pharma', 'Coromandel Textiles', 'Pulse Digital Media',
];

const CITIES: Array<[string, string]> = [
  ['Bengaluru', 'Karnataka'],
  ['Mumbai', 'Maharashtra'],
  ['Hyderabad', 'Telangana'],
  ['Pune', 'Maharashtra'],
  ['Gurugram', 'Haryana'],
  ['Chennai', 'Tamil Nadu'],
  ['Ahmedabad', 'Gujarat'],
  ['New Delhi', 'Delhi'],
  ['Kolkata', 'West Bengal'],
  ['Noida', 'Uttar Pradesh'],
];

const PRODUCT_CATALOG: Array<{
  prefix: string;
  category: string;
  names: string[];
  basePrice: number;
}> = [
  {
    prefix: 'NX-CLD',
    category: 'Cloud & Licenses',
    basePrice: 18500,
    names: [
      'Nexus Enterprise Seat Pack', 'ZeroTrust SSO Module', 'Telemetry Stream License', 'Edge CDN Bandwidth Tier',
      'Audit Vault Archive Plan', 'API Gateway Enterprise', 'Workflow Automation Suite', 'BI Connector Runtime',
      'Compliance Guard Pack', 'Multi-Region Failover Key', 'Identity Federation Addon', 'Managed Postgres Node',
      'Real-Time Fraud Shield', 'Event Bus High-Throughput', 'Developer Sandbox Cluster', 'SLA Priority Support',
      'Data Warehouse Sync', 'Policy Engine Runtime', 'Encrypted Backup Vault', 'Observability Pro Pack',
    ],
  },
  {
    prefix: 'NX-NET',
    category: 'Networking Hardware',
    basePrice: 24800,
    names: [
      'CoreSwitch 24P PoE+', 'SD-WAN Branch Gateway', 'Mesh Wi-Fi 7 Access Point', '10G SFP+ Fiber Module',
      'Rackmount Patch Chassis', 'Dual-WAN Failover Router', 'Industrial Edge Switch', 'Smart Rack PDU 16A',
      'Redundant Power Supply Unit', 'Cat6A Shielded Bundle', 'Campus Core Router X4', 'VPN Concentrator Appliance',
      'PoE Injector Array', 'Optical Transceiver Pair', 'DIN-Rail Managed Switch', 'Branch LTE Backup Modem',
      'Load Balancer Hardware', 'Fiber Splice Enclosure', 'Console Server 16-Port', 'Network Tap Analyzer',
    ],
  },
  {
    prefix: 'NX-SEC',
    category: 'Security Appliances',
    basePrice: 32000,
    names: [
      'NextGen Firewall X200', 'Hardware Security Module', 'Endpoint Isolation Token', 'DDoS Scrubbing Node',
      'Biometric Access Reader', 'Encrypted NVMe Key Drive', 'Air-Gap Backup Appliance', 'SIEM Collector Box',
      'Packet Inspection Probe', 'Zero-Day Sandbox Node', 'SmartCard Auth Terminal', 'SSL Offload Accelerator',
      'TLS Certificate Appliance', 'NAC Policy Enforcer', 'Intrusion Sensor Pro', 'Secure KVM Switch',
      'Tamper-Evident Rack Lock', 'Hardware MFA Key Pack', 'Log Integrity Signer', 'Micro-Segmentation Hub',
    ],
  },
  {
    prefix: 'NX-CMP',
    category: 'Compute & Storage',
    basePrice: 44500,
    names: [
      'RackServer 1U Xeon Node', 'NVMe All-Flash Array', 'Edge AI Inference Box', '4U Storage Expansion Bay',
      'ECC Memory Kit 128GB', 'Enterprise U.3 SSD 7.6TB', 'GPU Compute Blade', 'High-Availability Controller',
      'RAID Cache Battery Module', 'SAS HBA Controller Card', 'Hot-Swap Drive Caddy Set', 'Liquid Cooling Manifold',
      'Server Rail Mounting Kit', 'Blade Chassis Interconnect', 'Archival Tape Cartridge', 'Workstation Tower Pro',
      'Hyperconverged Starter Node', 'UPS Online 3kVA Rack', 'Smart Environmental Sensor', 'NVMe-oF Bridge Card',
    ],
  },
  {
    prefix: 'NX-PER',
    category: 'Workspace Peripherals',
    basePrice: 6400,
    names: [
      '4K USB-C Enterprise Dock', '32-Inch IPS Reference Display', 'Noise-Canceling ANC Headset', 'Conference Room Bar Pro',
      'Mechanical Tactile Keyboard', 'Ergonomic Precision Mouse', 'Dual Monitor Gas Arm', 'PoE VoIP Desk Phone',
      'Smart Badge Printer', 'Barcode Scanner Wireless', 'Thermal Receipt Terminal', 'USB-C 140W GaN Charger',
      'Encrypted Flash Vault 256GB', 'Conference Table Mic Pod', '4K PTZ Meeting Camera', 'Surge-Protected Desk Hub',
      'Laptop Privacy Filter 14"', 'Standing Desk Controller', 'RFID Inventory Reader', 'Mobile POS Dock Station',
    ],
  },
];

const FAILURE_REASONS: Array<{ reason: string; code: string; weight: number }> = [
  { reason: 'Insufficient Funds', code: 'ERR_INSUFFICIENT_FUNDS', weight: 0.30 },
  { reason: 'Card Declined by Issuer', code: 'ERR_ISSUER_DECLINE', weight: 0.26 },
  { reason: '3DS Authentication Timeout', code: 'ERR_3DS_TIMEOUT', weight: 0.20 },
  { reason: 'Gateway Network Error', code: 'ERR_GATEWAY_TIMEOUT', weight: 0.14 },
  { reason: 'Velocity Limit Exceeded', code: 'ERR_VELOCITY_LIMIT', weight: 0.10 },
];

const DELAY_REASONS = [
  'Carrier Hub Congestion',
  'Customs Clearance Hold',
  'Regional Weather Disruption',
  'Warehouse Dispatch Backlog',
  'Incomplete Consignee Verification',
];

const PAYMENT_METHODS = ['UPI', 'Corporate Card', 'NetBanking', 'Credit Card', 'NEFT/RTGS'] as const;
const GATEWAYS = ['Razorpay', 'Stripe India', 'PayU', 'Cashfree'] as const;

function pickFailure(rand: () => number) {
  const r = rand();
  let acc = 0;
  for (const item of FAILURE_REASONS) {
    acc += item.weight;
    if (r <= acc) return item;
  }
  return FAILURE_REASONS[0];
}

export async function ensureSeeded(force = false): Promise<{ seeded: boolean; counts: Record<string, number> }> {
  if (!force) {
    const [userCount, txCount, orderCount] = await Promise.all([
      User.countDocuments(),
      Transaction.countDocuments(),
      Order.countDocuments(),
    ]);
    if (userCount >= 3 && txCount >= 900 && orderCount >= 200) {
      return {
        seeded: false,
        counts: {
          users: userCount,
          transactions: txCount,
          orders: orderCount,
          products: await Product.countDocuments(),
          customers: await Customer.countDocuments(),
        },
      };
    }
  }

  await Promise.all([
    User.deleteMany({}),
    Customer.deleteMany({}),
    Product.deleteMany({}),
    Order.deleteMany({}),
    Transaction.deleteMany({}),
    WorkflowExecution.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);

  const rand = createRng(20261130);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const fixedSampleDate = new Date('2026-11-30T12:30:00.000Z');

  // 1. Demo Users
  const demoPasswordHash = await bcrypt.hash('NexusDemo!2026', 10);
  const users = await User.insertMany([
    {
      name: 'Aarav Mehta',
      email: 'analyst@nexus-demo.io',
      passwordHash: demoPasswordHash,
      role: 'ANALYST',
      department: 'Revenue Operations',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
    },
    {
      name: 'Priya Sharma',
      email: 'manager@nexus-demo.io',
      passwordHash: demoPasswordHash,
      role: 'MANAGER',
      department: 'Operations & Finance',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
    },
    {
      name: 'Rohan Kulkarni',
      email: 'admin@nexus-demo.io',
      passwordHash: demoPasswordHash,
      role: 'ADMIN',
      department: 'Platform Administration',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
    },
  ]);

  // 2. 100 Customers
  const segments: Array<'Enterprise' | 'Mid-Market' | 'SMB'> = ['Enterprise', 'Mid-Market', 'SMB'];
  const customerDocs = [];
  for (let i = 1; i <= 100; i++) {
    const first = FIRST_NAMES[(i * 3) % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7) % LAST_NAMES.length];
    const company = COMPANIES[(i - 1) % COMPANIES.length] + (i > 20 ? ` Unit ${Math.ceil(i / 20)}` : '');
    const [city, state] = CITIES[i % CITIES.length];
    const segment = segments[i % 3];
    const joinedDaysAgo = 45 + Math.floor(rand() * 320);
    customerDocs.push({
      customerId: `CUST-${1000 + i}`,
      name: i === 24 ? 'Vikram Nair' : `${first} ${last}`,
      email: i === 24 ? 'vikram.nair@kiteworks-demo.in' : `${first.toLowerCase()}.${last.toLowerCase()}${i}@example-corp.in`,
      company: i === 24 ? 'Kiteworks Logistics' : company,
      segment,
      city,
      state,
      totalOrders: 0,
      lifetimeValue: 0,
      joinedAt: new Date(now.getTime() - joinedDaysAgo * 86400000),
      isSynthetic: true,
    });
  }
  await Customer.insertMany(customerDocs);

  // 3. 100 Products
  const productDocs: Array<{
    sku: string;
    name: string;
    category: string;
    unitPrice: number;
    costPrice: number;
    stockQuantity: number;
    totalSold: number;
    totalRevenue: number;
    rating: number;
    status: 'active' | 'low_stock';
    isSynthetic: boolean;
  }> = [];

  for (const cat of PRODUCT_CATALOG) {
    cat.names.forEach((name, idx) => {
      const num = idx + 1;
      const sku = `${cat.prefix}-${String(num).padStart(3, '0')}`;
      const variance = 0.65 + rand() * 1.15;
      const unitPrice = Math.round((cat.basePrice * variance) / 100) * 100;
      const costPrice = Math.round((unitPrice * (0.52 + rand() * 0.14)) / 50) * 50;
      const stockQuantity = Math.floor(6 + rand() * 140);
      productDocs.push({
        sku,
        name,
        category: cat.category,
        unitPrice,
        costPrice,
        stockQuantity,
        totalSold: 0,
        totalRevenue: 0,
        rating: Number((4.0 + rand() * 0.95).toFixed(1)),
        status: stockQuantity < 18 ? 'low_stock' : 'active',
        isSynthetic: true,
      });
    });
  }

  // Ensure clear top-3 product leaders for Demo B ("Compare the three highest-revenue products")
  productDocs[0].name = 'Nexus Enterprise Seat Pack';
  productDocs[0].unitPrice = 38000;
  productDocs[60].name = 'RackServer 1U Xeon Node';
  productDocs[60].unitPrice = 74000;
  productDocs[40].name = 'NextGen Firewall X200';
  productDocs[40].unitPrice = 52000;

  // 4. 200 Orders (#1001 to #1200)
  const orderDocs = [];
  const customerTotals = new Map<string, { orders: number; ltv: number }>();

  for (let i = 1; i <= 200; i++) {
    const orderNumber = 1000 + i;
    const customer = orderNumber === 1024 ? customerDocs[23] : customerDocs[Math.floor(rand() * customerDocs.length)];

    const itemCount = orderNumber === 1024 ? 1 : 1 + Math.floor(rand() * 3);
    const items: IOrderItem[] = [];
    let totalAmount = 0;

    for (let j = 0; j < itemCount; j++) {
      // Bias slightly toward top products so there's a strong realistic revenue curve
      let prodIdx = Math.floor(rand() * productDocs.length);
      if (rand() < 0.24) {
        const leaders = [0, 60, 40, 20, 61, 41];
        prodIdx = leaders[Math.floor(rand() * leaders.length)];
      }
      const prod = productDocs[prodIdx];
      const quantity = orderNumber === 1024 ? 1 : 1 + Math.floor(rand() * 4);
      const unitPrice = orderNumber === 1024 ? 24800 : prod.unitPrice;
      const lineTotal = unitPrice * quantity;
      totalAmount += lineTotal;

      prod.totalSold += quantity;
      prod.totalRevenue += lineTotal;

      items.push({
        productId: prod.sku,
        sku: prod.sku,
        name: orderNumber === 1024 ? 'SD-WAN Branch Gateway' : prod.name,
        category: orderNumber === 1024 ? 'Networking Hardware' : prod.category,
        quantity,
        unitPrice,
        lineTotal,
      });
    }

    // Order dates across past 75 days (plenty in current month / November)
    const daysAgo = orderNumber === 1024 ? 6 : Math.floor(rand() * 75);
    const orderedAt = new Date(fixedSampleDate.getTime() - daysAgo * 86400000 - Math.floor(rand() * 36000000));
    const expectedDeliveryAt = new Date(orderedAt.getTime() + 4 * 86400000);

    let status: 'processing' | 'shipped' | 'delivered' | 'delayed' | 'refunded' | 'cancelled' = 'delivered';
    let deliveredAt: Date | null = new Date(expectedDeliveryAt.getTime() - 12 * 3600000);
    let delayDays = 0;
    let delayReason: string | null = null;

    if (orderNumber === 1024) {
      status = 'delivered';
      deliveredAt = new Date(orderedAt.getTime() + 3 * 86400000);
    } else if (i % 7 === 0) {
      status = 'delayed';
      deliveredAt = null;
      delayDays = 2 + Math.floor(rand() * 12);
      delayReason = DELAY_REASONS[i % DELAY_REASONS.length];
    } else if (daysAgo <= 2) {
      status = rand() < 0.5 ? 'processing' : 'shipped';
      deliveredAt = null;
    } else if (i % 29 === 0) {
      status = 'cancelled';
      deliveredAt = null;
    }

    const prev = customerTotals.get(customer.customerId) || { orders: 0, ltv: 0 };
    customerTotals.set(customer.customerId, {
      orders: prev.orders + 1,
      ltv: prev.ltv + (status !== 'cancelled' ? totalAmount : 0),
    });

    orderDocs.push({
      orderNumber,
      customerId: customer.customerId,
      customerName: customer.name,
      customerEmail: customer.email,
      customerCompany: customer.company,
      items,
      totalAmount,
      status,
      orderedAt,
      expectedDeliveryAt,
      deliveredAt,
      delayDays,
      delayReason,
      refundStatus: 'none' as const,
      refundedAt: null,
      refundedBy: null,
      refundReason: null,
      isSynthetic: true,
    });
  }

  await Product.insertMany(productDocs);
  await Order.insertMany(orderDocs);

  // Sync customer lifetime totals
  const customerBulkOps = Array.from(customerTotals.entries()).map(([customerId, stats]) => ({
    updateOne: {
      filter: { customerId },
      update: { $set: { totalOrders: stats.orders, lifetimeValue: stats.ltv } },
    },
  }));
  if (customerBulkOps.length > 0) {
    await Customer.bulkWrite(customerBulkOps);
  }

  // 5. 1,000 Transactions
  // Guarantee ~42 transactions dated TODAY (with ~18 failed across all 5 reasons & high-value > ₹10,000)
  // Guarantee rich distribution across November (current month) and previous 5 months
  const txDocs = [];
  const todayCount = 42;

  for (let i = 1; i <= 1000; i++) {
    const transactionId = `TXN-${90000 + i}`;
    const order = i === 24 ? orderDocs.find((o) => o.orderNumber === 1024)! : orderDocs[(i - 1) % orderDocs.length];

    let createdAt: Date;
    let isFailed = false;

    if (i <= todayCount) {
      // Deterministic fixed time offsets today (08:00 + i*10m) so counts & totals never drift with wall clock
      createdAt = new Date(startOfToday.getTime() + (480 + i * 10) * 60000);
      // 18 of today's 42 transactions fail
      isFailed = i <= 18;
    } else if (i <= 340) {
      const daysBack = 1 + Math.floor(rand() * 25);
      createdAt = new Date(
        fixedSampleDate.getFullYear(),
        fixedSampleDate.getMonth(),
        Math.max(1, fixedSampleDate.getDate() - daysBack),
        Math.floor(rand() * 23),
        Math.floor(rand() * 59)
      );
      isFailed = rand() < 0.14;
    } else {
      const daysBack = 1 + Math.floor(rand() * 150);
      createdAt = new Date(fixedSampleDate.getTime() - daysBack * 86400000 - Math.floor(rand() * 43200000));
      isFailed = rand() < 0.11;
    }

    // Also make sure November 2026 specifically has robust transactions even if clock shifts
    const method = PAYMENT_METHODS[Math.floor(rand() * PAYMENT_METHODS.length)];
    const gateway = GATEWAYS[Math.floor(rand() * GATEWAYS.length)];

    const amount = order.totalAmount;

    if (order.orderNumber === 1024 && i === 24) {
      isFailed = false;
    }

    const failure = isFailed ? pickFailure(rand) : null;

    txDocs.push({
      transactionId,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      amount,
      currency: 'INR',
      paymentMethod: method,
      gateway,
      status: isFailed ? 'failed' : 'succeeded',
      failureReason: failure ? failure.reason : null,
      failureCode: failure ? failure.code : null,
      createdAt,
      isSynthetic: true,
    });
  }

  await Transaction.insertMany(txDocs);

  // 6. Seed initial deterministic sample WorkflowExecution + AuditLog entries
  const analystUser = users[0];
  const managerUser = users[1];
  const sampleTime1 = fixedSampleDate;
  const sampleTime2 = new Date('2026-11-29T13:30:00.000Z');

  const delayedSample = orderDocs.filter((o) => o.status === 'delayed').slice(0, 8);
  const top3Products = [...productDocs].sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 3);

  await WorkflowExecution.insertMany([
    {
      workflowId: 'WF-SAMPLE-101',
      userId: analystUser._id.toString(),
      userEmail: analystUser.email,
      userRole: analystUser.role,
      instruction: 'Find delayed orders across active shipments',
      workflowName: 'Delayed Order Triage',
      intentType: 'find_delayed_orders',
      mode: 'demo_fallback',
      status: 'completed',
      assistantMessage: `Found ${orderDocs.filter((o) => o.status === 'delayed').length} delayed orders requiring logistics follow-up.`,
      dynamicView: 'delayed_orders',
      plan: {
        intent: 'find_delayed_orders',
        entity: 'orders',
        filters: { status: 'delayed' },
        actions: ['find_delayed_orders', 'calculate_statistics'],
      },
      stages: [
        { key: 'understand', label: 'Understanding request', status: 'completed', detail: 'Identified delayed shipment query.', timestamp: sampleTime1 },
        { key: 'resources', label: 'Identifying application resources', status: 'completed', detail: 'Selected Orders & Customers collections.', timestamp: sampleTime1 },
        { key: 'plan', label: 'Generating workflow', status: 'completed', detail: '2-step read & aggregation workflow.', timestamp: sampleTime1 },
        { key: 'permissions', label: 'Validating permissions', status: 'completed', detail: 'ANALYST read access verified.', timestamp: sampleTime1 },
        { key: 'execute', label: 'Executing approved actions', status: 'completed', detail: 'Retrieved delayed orders from MongoDB.', timestamp: sampleTime1 },
        { key: 'verify', label: 'Verifying results', status: 'completed', detail: 'Verified record counts and delay calculations.', timestamp: sampleTime1 },
      ],
      results: {
        orders: delayedSample,
        totalDelayed: orderDocs.filter((o) => o.status === 'delayed').length,
        avgDelayDays: 6.4,
        atRiskRevenue: delayedSample.reduce((s, o) => s + o.totalAmount, 0),
        reasonBreakdown: [
          { reason: 'Carrier Hub Congestion', count: 7 },
          { reason: 'Customs Clearance Hold', count: 6 },
          { reason: 'Warehouse Dispatch Backlog', count: 6 },
        ],
      },
      summary: 'Sample preloaded workflow: identified delayed fulfillment shipments and impacted customers.',
      actionCount: 2,
      executionTimeMs: 142,
      createdAt: sampleTime1,
      completedAt: sampleTime1,
    },
    {
      workflowId: 'WF-SAMPLE-102',
      userId: managerUser._id.toString(),
      userEmail: managerUser.email,
      userRole: managerUser.role,
      instruction: 'Compare our top three products by revenue',
      workflowName: 'Top Product Revenue Comparison',
      intentType: 'compare_products',
      mode: 'demo_fallback',
      status: 'completed',
      assistantMessage: `Compared top 3 revenue-generating products led by ${top3Products[0]?.name}.`,
      dynamicView: 'product_comparison',
      plan: {
        intent: 'compare_products',
        entity: 'products',
        filters: { limit: 3 },
        actions: ['fetch_products', 'compare_products', 'calculate_statistics'],
      },
      stages: [
        { key: 'understand', label: 'Understanding request', status: 'completed', detail: 'Identified product revenue comparison.', timestamp: sampleTime2 },
        { key: 'resources', label: 'Identifying application resources', status: 'completed', detail: 'Selected Products catalog.', timestamp: sampleTime2 },
        { key: 'plan', label: 'Generating workflow', status: 'completed', detail: '3-step comparison pipeline.', timestamp: sampleTime2 },
        { key: 'permissions', label: 'Validating permissions', status: 'completed', detail: 'MANAGER read access verified.', timestamp: sampleTime2 },
        { key: 'execute', label: 'Executing approved actions', status: 'completed', detail: 'Aggregated top product revenue.', timestamp: sampleTime2 },
        { key: 'verify', label: 'Verifying results', status: 'completed', detail: 'Verified revenue totals against catalog.', timestamp: sampleTime2 },
      ],
      results: {
        products: top3Products,
        totalComparedRevenue: top3Products.reduce((s, p) => s + p.totalRevenue, 0),
        totalComparedUnits: top3Products.reduce((s, p) => s + p.totalSold, 0),
      },
      summary: 'Sample preloaded workflow: ranked top 3 SKUs by gross revenue and margin contribution.',
      actionCount: 3,
      executionTimeMs: 118,
      createdAt: sampleTime2,
      completedAt: sampleTime2,
    },
  ]);

  await AuditLog.insertMany([
    {
      auditId: 'AUD-SAMPLE-001',
      workflowId: 'WF-SAMPLE-101',
      userId: analystUser._id.toString(),
      userEmail: analystUser.email,
      userRole: analystUser.role,
      instruction: 'Find delayed orders across active shipments',
      intent: 'find_delayed_orders',
      actionIds: ['find_delayed_orders', 'calculate_statistics'],
      decision: 'ALLOWED',
      reason: 'Read-only order inquiry permitted for ANALYST role.',
      targetResource: 'orders',
      verificationStatus: 'VERIFIED',
      timestamp: sampleTime1,
    },
    {
      auditId: 'AUD-SAMPLE-002',
      workflowId: 'WF-SAMPLE-102',
      userId: managerUser._id.toString(),
      userEmail: managerUser.email,
      userRole: managerUser.role,
      instruction: 'Compare our top three products by revenue',
      intent: 'compare_products',
      actionIds: ['fetch_products', 'compare_products', 'calculate_statistics'],
      decision: 'ALLOWED',
      reason: 'Analytical product comparison permitted for MANAGER role.',
      targetResource: 'products',
      verificationStatus: 'VERIFIED',
      timestamp: sampleTime2,
    },
  ]);

  return {
    seeded: true,
    counts: {
      users: users.length,
      customers: customerDocs.length,
      products: productDocs.length,
      orders: orderDocs.length,
      transactions: txDocs.length,
    },
  };
}
