import {
  AuditLogEntry,
  AuthUser,
  DynamicViewType,
  ExecutionStage,
  PlannedStep,
  RoleCapabilities,
  UserRole,
  WorkflowExecution,
  WorkspaceOverviewData,
} from '../types';

const DELTA_KEY = 'nexus_local_delta_v2';
const SCHEMA_VERSION = 2;
let memoryStore: LocalStore | null = null;

interface LocalDelta {
  schemaVersion: number;
  orderOverrides: Record<number, Partial<LocalOrder>>;
  createdOrders?: LocalOrder[];
  txOverrides?: Record<string, Partial<LocalTransaction>>;
  createdTransactions?: LocalTransaction[];
  productOverrides?: Record<string, Partial<LocalProduct>>;
  customerOverrides?: Record<string, Partial<LocalCustomer>>;
  userRoleOverrides: Record<string, UserRole>;
  workflows: WorkflowExecution[];
  auditLogs: AuditLogEntry[];
}

interface LocalUser extends AuthUser {
  isDemoUser: boolean;
}

interface LocalOrder {
  orderNumber: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerCompany: string;
  items: Array<{
    productId: string;
    sku: string;
    name: string;
    category: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  totalAmount: number;
  status: 'processing' | 'shipped' | 'delivered' | 'delayed' | 'refunded' | 'cancelled';
  orderedAt: string;
  expectedDeliveryAt: string;
  deliveredAt: string | null;
  delayDays: number;
  delayReason: string | null;
  refundStatus: 'none' | 'refunded';
  refundedAt: string | null;
  refundedBy: string | null;
  refundReason: string | null;
  isMutated?: boolean;
  isCreated?: boolean;
}

interface LocalTransaction {
  transactionId: string;
  orderNumber: number;
  customerId: string;
  customerName: string;
  amount: number;
  currency: 'INR';
  paymentMethod: string;
  gateway: string;
  status: 'succeeded' | 'failed' | 'refunded';
  failureReason: string | null;
  failureCode: string | null;
  createdAt: string;
  isMutated?: boolean;
  isCreated?: boolean;
}

interface LocalProduct {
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
  isMutated?: boolean;
}

interface LocalCustomer {
  customerId: string;
  name: string;
  email: string;
  company: string;
  segment: 'Enterprise' | 'Mid-Market' | 'SMB';
  city: string;
  state: string;
  totalOrders: number;
  lifetimeValue: number;
  joinedAt: string;
  isMutated?: boolean;
}

interface LocalStore {
  seededDate: string;
  users: LocalUser[];
  customers: LocalCustomer[];
  products: LocalProduct[];
  orders: LocalOrder[];
  transactions: LocalTransaction[];
  workflows: WorkflowExecution[];
  auditLogs: AuditLogEntry[];
}

const ROLE_CAPABILITIES: Record<UserRole, RoleCapabilities> = {
  ADMIN: {
    label: 'Workspace Administrator',
    description: 'Full operational control across analytics, order lifecycle, refunds, and user role governance.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
      'write:order_status',
      'write:refund',
      'admin:manage_roles',
    ],
    restricted: [],
  },
  MANAGER: {
    label: 'Operations Manager',
    description: 'Authorized to investigate records, generate reports, update order statuses, and approve refunds.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
      'write:order_status',
      'write:refund',
    ],
    restricted: ['admin:manage_roles'],
  },
  ANALYST: {
    label: 'Business Analyst',
    description: 'Read-only analytical access to investigate transactions, compare products, and export reports. Cannot alter orders or issue refunds.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
    ],
    restricted: ['write:order_status', 'write:refund', 'admin:manage_roles'],
  },
};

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
  ['Bengaluru', 'Karnataka'], ['Mumbai', 'Maharashtra'], ['Hyderabad', 'Telangana'],
  ['Pune', 'Maharashtra'], ['Gurugram', 'Haryana'], ['Chennai', 'Tamil Nadu'],
  ['Ahmedabad', 'Gujarat'], ['New Delhi', 'Delhi'], ['Kolkata', 'West Bengal'],
  ['Noida', 'Uttar Pradesh'],
];
const PRODUCT_CATALOG = [
  {
    prefix: 'NX-CLD', category: 'Cloud & Licenses', basePrice: 18500,
    names: [
      'Nexus Enterprise Seat Pack', 'ZeroTrust SSO Module', 'Telemetry Stream License', 'Edge CDN Bandwidth Tier',
      'Audit Vault Archive Plan', 'API Gateway Enterprise', 'Workflow Automation Suite', 'BI Connector Runtime',
      'Compliance Guard Pack', 'Multi-Region Failover Key', 'Identity Federation Addon', 'Managed Postgres Node',
      'Real-Time Fraud Shield', 'Event Bus High-Throughput', 'Developer Sandbox Cluster', 'SLA Priority Support',
      'Data Warehouse Sync', 'Policy Engine Runtime', 'Encrypted Backup Vault', 'Observability Pro Pack',
    ],
  },
  {
    prefix: 'NX-NET', category: 'Networking Hardware', basePrice: 24800,
    names: [
      'CoreSwitch 24P PoE+', 'SD-WAN Branch Gateway', 'Mesh Wi-Fi 7 Access Point', '10G SFP+ Fiber Module',
      'Rackmount Patch Chassis', 'Dual-WAN Failover Router', 'Industrial Edge Switch', 'Smart Rack PDU 16A',
      'Redundant Power Supply Unit', 'Cat6A Shielded Bundle', 'Campus Core Router X4', 'VPN Concentrator Appliance',
      'PoE Injector Array', 'Optical Transceiver Pair', 'DIN-Rail Managed Switch', 'Branch LTE Backup Modem',
      'Load Balancer Hardware', 'Fiber Splice Enclosure', 'Console Server 16-Port', 'Network Tap Analyzer',
    ],
  },
  {
    prefix: 'NX-SEC', category: 'Security Appliances', basePrice: 32000,
    names: [
      'NextGen Firewall X200', 'Hardware Security Module', 'Endpoint Isolation Token', 'DDoS Scrubbing Node',
      'Biometric Access Reader', 'Encrypted NVMe Key Drive', 'Air-Gap Backup Appliance', 'SIEM Collector Box',
      'Packet Inspection Probe', 'Zero-Day Sandbox Node', 'SmartCard Auth Terminal', 'SSL Offload Accelerator',
      'TLS Certificate Appliance', 'NAC Policy Enforcer', 'Intrusion Sensor Pro', 'Secure KVM Switch',
      'Tamper-Evident Rack Lock', 'Hardware MFA Key Pack', 'Log Integrity Signer', 'Micro-Segmentation Hub',
    ],
  },
  {
    prefix: 'NX-CMP', category: 'Compute & Storage', basePrice: 44500,
    names: [
      'RackServer 1U Xeon Node', 'NVMe All-Flash Array', 'Edge AI Inference Box', '4U Storage Expansion Bay',
      'ECC Memory Kit 128GB', 'Enterprise U.3 SSD 7.6TB', 'GPU Compute Blade', 'High-Availability Controller',
      'RAID Cache Battery Module', 'SAS HBA Controller Card', 'Hot-Swap Drive Caddy Set', 'Liquid Cooling Manifold',
      'Server Rail Mounting Kit', 'Blade Chassis Interconnect', 'Archival Tape Cartridge', 'Workstation Tower Pro',
      'Hyperconverged Starter Node', 'UPS Online 3kVA Rack', 'Smart Environmental Sensor', 'NVMe-oF Bridge Card',
    ],
  },
  {
    prefix: 'NX-PER', category: 'Workspace Peripherals', basePrice: 6400,
    names: [
      '4K USB-C Enterprise Dock', '32-Inch IPS Reference Display', 'Noise-Canceling ANC Headset', 'Conference Room Bar Pro',
      'Mechanical Tactile Keyboard', 'Ergonomic Precision Mouse', 'Dual Monitor Gas Arm', 'PoE VoIP Desk Phone',
      'Smart Badge Printer', 'Barcode Scanner Wireless', 'Thermal Receipt Terminal', 'USB-C 140W GaN Charger',
      'Encrypted Flash Vault 256GB', 'Conference Table Mic Pod', '4K PTZ Meeting Camera', 'Surge-Protected Desk Hub',
      'Laptop Privacy Filter 14"', 'Standing Desk Controller', 'RFID Inventory Reader', 'Mobile POS Dock Station',
    ],
  },
];

const FAILURE_REASONS = [
  { reason: 'Insufficient Funds', code: 'ERR_INSUFFICIENT_FUNDS', weight: 0.3 },
  { reason: 'Card Declined by Issuer', code: 'ERR_ISSUER_DECLINE', weight: 0.26 },
  { reason: '3DS Authentication Timeout', code: 'ERR_3DS_TIMEOUT', weight: 0.2 },
  { reason: 'Gateway Network Error', code: 'ERR_GATEWAY_TIMEOUT', weight: 0.14 },
  { reason: 'Velocity Limit Exceeded', code: 'ERR_VELOCITY_LIMIT', weight: 0.1 },
];
const DELAY_REASONS = [
  'Carrier Hub Congestion',
  'Customs Clearance Hold',
  'Regional Weather Disruption',
  'Warehouse Dispatch Backlog',
  'Incomplete Consignee Verification',
];
const PAYMENT_METHODS = ['UPI', 'Corporate Card', 'NetBanking', 'Credit Card', 'NEFT/RTGS'];
const GATEWAYS = ['Razorpay', 'Stripe India', 'PayU', 'Cashfree'];

function createInitialStore(): LocalStore {
  const rand = createRng(20261130);
  const fixedRef = new Date('2026-11-30T15:30:00.000Z');
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  const users: LocalUser[] = [
    {
      userId: 'usr-analyst',
      name: 'Aarav Mehta',
      email: 'analyst@nexus-demo.io',
      role: 'ANALYST',
      department: 'Revenue Operations',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
      capabilities: ROLE_CAPABILITIES.ANALYST,
    },
    {
      userId: 'usr-manager',
      name: 'Priya Sharma',
      email: 'manager@nexus-demo.io',
      role: 'MANAGER',
      department: 'Operations & Finance',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
      capabilities: ROLE_CAPABILITIES.MANAGER,
    },
    {
      userId: 'usr-admin',
      name: 'Rohan Kulkarni',
      email: 'admin@nexus-demo.io',
      role: 'ADMIN',
      department: 'Platform Administration',
      workspaceName: 'Meridian Commerce India',
      isDemoUser: true,
      capabilities: ROLE_CAPABILITIES.ADMIN,
    },
  ];

  const segments: Array<'Enterprise' | 'Mid-Market' | 'SMB'> = ['Enterprise', 'Mid-Market', 'SMB'];
  const customers: LocalCustomer[] = [];
  for (let i = 1; i <= 100; i++) {
    const first = FIRST_NAMES[(i * 3) % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7) % LAST_NAMES.length];
    const company = COMPANIES[(i - 1) % COMPANIES.length] + (i > 20 ? ` Unit ${Math.ceil(i / 20)}` : '');
    const [city, state] = CITIES[i % CITIES.length];
    customers.push({
      customerId: `CUST-${1000 + i}`,
      name: i === 24 ? 'Vikram Nair' : `${first} ${last}`,
      email: i === 24 ? 'vikram.nair@kiteworks-demo.in' : `${first.toLowerCase()}.${last.toLowerCase()}${i}@example-corp.in`,
      company: i === 24 ? 'Kiteworks Logistics' : company,
      segment: segments[i % 3],
      city,
      state,
      totalOrders: 0,
      lifetimeValue: 0,
      joinedAt: new Date(fixedRef.getTime() - (45 + Math.floor(rand() * 320)) * 86400000).toISOString(),
    });
  }

  const products: LocalProduct[] = [];
  for (const cat of PRODUCT_CATALOG) {
    cat.names.forEach((name, idx) => {
      const sku = `${cat.prefix}-${String(idx + 1).padStart(3, '0')}`;
      const unitPrice = Math.round((cat.basePrice * (0.65 + rand() * 1.15)) / 100) * 100;
      const costPrice = Math.round((unitPrice * (0.52 + rand() * 0.14)) / 50) * 50;
      const stockQuantity = Math.floor(6 + rand() * 140);
      products.push({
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
      });
    });
  }
  products[0].name = 'Nexus Enterprise Seat Pack';
  products[0].unitPrice = 38000;
  products[60].name = 'RackServer 1U Xeon Node';
  products[60].unitPrice = 74000;
  products[40].name = 'NextGen Firewall X200';
  products[40].unitPrice = 52000;

  const orders: LocalOrder[] = [];
  const customerTotals = new Map<string, { orders: number; ltv: number }>();

  for (let i = 1; i <= 200; i++) {
    const orderNumber = 1000 + i;
    const customer = orderNumber === 1024 ? customers[23] : customers[Math.floor(rand() * customers.length)];
    const itemCount = orderNumber === 1024 ? 1 : 1 + Math.floor(rand() * 3);
    const items: LocalOrder['items'] = [];
    let totalAmount = 0;

    for (let j = 0; j < itemCount; j++) {
      let prodIdx = Math.floor(rand() * products.length);
      if (rand() < 0.24) {
        const leaders = [0, 60, 40, 20, 61, 41];
        prodIdx = leaders[Math.floor(rand() * leaders.length)];
      }
      const prod = products[prodIdx];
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

    const daysAgo = orderNumber === 1024 ? 6 : Math.floor(rand() * 75);
    const orderedAt = new Date(fixedRef.getTime() - daysAgo * 86400000 - Math.floor(rand() * 36000000));
    const expectedDeliveryAt = new Date(orderedAt.getTime() + 4 * 86400000);
    let status: LocalOrder['status'] = 'delivered';
    let deliveredAt: string | null = new Date(expectedDeliveryAt.getTime() - 12 * 3600000).toISOString();
    let delayDays = 0;
    let delayReason: string | null = null;

    if (orderNumber === 1024) {
      status = 'delivered';
      deliveredAt = new Date(orderedAt.getTime() + 3 * 86400000).toISOString();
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

    orders.push({
      orderNumber,
      customerId: customer.customerId,
      customerName: customer.name,
      customerEmail: customer.email,
      customerCompany: customer.company,
      items,
      totalAmount,
      status,
      orderedAt: orderedAt.toISOString(),
      expectedDeliveryAt: expectedDeliveryAt.toISOString(),
      deliveredAt,
      delayDays,
      delayReason,
      refundStatus: 'none',
      refundedAt: null,
      refundedBy: null,
      refundReason: null,
    });
  }

  customers.forEach((c) => {
    const totals = customerTotals.get(c.customerId);
    if (totals) {
      c.totalOrders = totals.orders;
      c.lifetimeValue = totals.ltv;
    }
  });

  const transactions: LocalTransaction[] = [];
  const todayCount = 42;
  for (let i = 1; i <= 1000; i++) {
    const order = i === 24 ? orders.find((o) => o.orderNumber === 1024)! : orders[(i - 1) % orders.length];
    let createdAt: Date;
    let isFailed = false;
    if (i <= todayCount) {
      createdAt = new Date(startOfToday.getTime() + (480 + i * 10) * 60000);
      isFailed = i <= 18;
    } else if (i <= 340) {
      const daysBack = 1 + Math.floor(rand() * 25);
      createdAt = new Date(
        fixedRef.getFullYear(),
        fixedRef.getMonth(),
        Math.max(1, fixedRef.getDate() - daysBack),
        Math.floor(rand() * 23),
        Math.floor(rand() * 59)
      );
      isFailed = rand() < 0.14;
    } else {
      const daysBack = 1 + Math.floor(rand() * 150);
      createdAt = new Date(fixedRef.getTime() - daysBack * 86400000 - Math.floor(rand() * 43200000));
      isFailed = rand() < 0.11;
    }

    const method = PAYMENT_METHODS[Math.floor(rand() * PAYMENT_METHODS.length)];
    const gateway = GATEWAYS[Math.floor(rand() * GATEWAYS.length)];
    if (order.orderNumber === 1024 && i === 24) {
      isFailed = false;
    }

    let failure = null;
    if (isFailed) {
      const r = rand();
      let acc = 0;
      for (const f of FAILURE_REASONS) {
        acc += f.weight;
        if (r <= acc) {
          failure = f;
          break;
        }
      }
      if (!failure) failure = FAILURE_REASONS[0];
    }

    transactions.push({
      transactionId: `TXN-${90000 + i}`,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      amount: order.totalAmount,
      currency: 'INR',
      paymentMethod: method,
      gateway,
      status: isFailed ? 'failed' : 'succeeded',
      failureReason: failure ? failure.reason : null,
      failureCode: failure ? failure.code : null,
      createdAt: createdAt.toISOString(),
    });
  }

  const sampleTime1 = '2026-11-30T12:30:00.000Z';
  const delayedOrders = orders.filter((o) => o.status === 'delayed');
  const workflows: WorkflowExecution[] = [
    {
      workflowId: 'WF-SAMPLE-101',
      userId: 'usr-analyst',
      userEmail: 'analyst@nexus-demo.io',
      userRole: 'ANALYST',
      instruction: 'Find delayed orders across active shipments',
      workflowName: 'Delayed Orders & Impacted Customers',
      intentType: 'find_delayed_orders',
      mode: 'demo_fallback',
      status: 'completed',
      assistantMessage: `Located ${delayedOrders.length} delayed order(s) requiring logistics follow-up.`,
      dynamicView: 'delayed_orders',
      plan: {
        intent: 'find_delayed_orders',
        workflowName: 'Delayed Orders & Impacted Customers',
        entity: 'orders',
        filters: { status: 'delayed' },
        steps: [
          { order: 1, actionId: 'find_delayed_orders', name: 'Find Delayed Shipments', description: 'Queries delayed orders ranked by delay duration.', category: 'read', requiredPermissions: ['read:orders'], requiresConfirmation: false, permitted: true },
          { order: 2, actionId: 'calculate_statistics', name: 'Compute Key Metrics', description: 'Calculates SLA delay averages and at-risk revenue.', category: 'read', requiredPermissions: ['analyze:data'], requiresConfirmation: false, permitted: true },
        ],
      },
      stages: [
        { key: 'understand', label: 'Understanding request', status: 'completed', detail: 'Interpreted delayed order inquiry.', timestamp: sampleTime1 },
        { key: 'resources', label: 'Identifying application resources', status: 'completed', detail: 'Selected orders dataset.', timestamp: sampleTime1 },
        { key: 'plan', label: 'Generating workflow', status: 'completed', detail: 'Sequenced Find Delayed Shipments -> Compute Key Metrics.', timestamp: sampleTime1 },
        { key: 'permissions', label: 'Validating permissions', status: 'completed', detail: 'Verified ANALYST read access.', timestamp: sampleTime1 },
        { key: 'execute', label: 'Executing approved actions', status: 'completed', detail: 'Executed 2 operation(s) successfully.', timestamp: sampleTime1 },
        { key: 'verify', label: 'Verifying results', status: 'completed', detail: `Verified ${delayedOrders.length} delayed order(s).`, timestamp: sampleTime1 },
      ],
      results: {
        orders: delayedOrders as unknown as Array<Record<string, unknown>>,
        statistics: {
          avgDelayDays: Number((delayedOrders.reduce((s, o) => s + o.delayDays, 0) / (delayedOrders.length || 1)).toFixed(1)),
          atRiskRevenue: delayedOrders.reduce((s, o) => s + o.totalAmount, 0),
        },
      },
      summary: `Located ${delayedOrders.length} delayed order(s) across active shipments.`,
      actionCount: 2,
      executionTimeMs: 42,
      conversationContext: [],
      createdAt: sampleTime1,
      completedAt: sampleTime1,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      auditId: 'AUD-SAMPLE-001',
      workflowId: 'WF-SAMPLE-101',
      userId: 'usr-analyst',
      userEmail: 'analyst@nexus-demo.io',
      userRole: 'ANALYST',
      instruction: 'Find delayed orders across active shipments',
      intent: 'find_delayed_orders',
      actionIds: ['find_delayed_orders', 'calculate_statistics'],
      decision: 'ALLOWED',
      reason: 'Read-only order inquiry permitted for ANALYST role.',
      targetResource: 'orders',
      verificationStatus: 'VERIFIED',
      timestamp: sampleTime1,
    },
  ];

  return {
    seededDate: startOfToday.toISOString().slice(0, 10),
    users,
    customers,
    products,
    orders,
    transactions,
    workflows,
    auditLogs,
  };
}

function compactWorkflowForStorage(wf: WorkflowExecution): WorkflowExecution {
  return {
    ...wf,
    results: {
      ...wf.results,
      transactions: wf.results?.transactions ? wf.results.transactions.slice(0, 30) : undefined,
      orders: wf.results?.orders ? wf.results.orders.slice(0, 30) : undefined,
      products: wf.results?.products ? wf.results.products.slice(0, 30) : undefined,
      customers: wf.results?.customers ? wf.results.customers.slice(0, 30) : undefined,
    },
  };
}

function loadStore(): LocalStore {
  if (memoryStore) {
    return memoryStore;
  }

  const base = createInitialStore();
  try {
    localStorage.removeItem('nexus_local_store_v1');
    const raw = localStorage.getItem(DELTA_KEY);
    if (raw) {
      const delta = JSON.parse(raw) as LocalDelta;
      if (delta && delta.schemaVersion === SCHEMA_VERSION) {
        if (Array.isArray(delta.createdOrders) && delta.createdOrders.length > 0) {
          const existingNums = new Set(base.orders.map((o) => o.orderNumber));
          const uniqueCreated = delta.createdOrders.filter((o) => !existingNums.has(o.orderNumber));
          base.orders = [...uniqueCreated, ...base.orders];
        }
        if (delta.orderOverrides) {
          base.orders = base.orders.map((ord) =>
            delta.orderOverrides[ord.orderNumber]
              ? { ...ord, ...delta.orderOverrides[ord.orderNumber] }
              : ord
          );
          base.transactions = base.transactions.map((tx) => {
            const ov = delta.orderOverrides[tx.orderNumber];
            if (ov && ov.status === 'refunded' && tx.status === 'succeeded') {
              return { ...tx, status: 'refunded' };
            }
            return tx;
          });
        }
        if (Array.isArray(delta.createdTransactions) && delta.createdTransactions.length > 0) {
          const existingTxIds = new Set(base.transactions.map((t) => t.transactionId));
          const uniqueCreatedTx = delta.createdTransactions.filter((t) => !existingTxIds.has(t.transactionId));
          base.transactions = [...uniqueCreatedTx, ...base.transactions];
        }
        if (delta.txOverrides) {
          base.transactions = base.transactions.map((tx) =>
            delta.txOverrides?.[tx.transactionId]
              ? { ...tx, ...delta.txOverrides[tx.transactionId] }
              : tx
          );
        }
        if (delta.productOverrides) {
          base.products = base.products.map((prod) =>
            delta.productOverrides?.[prod.sku]
              ? { ...prod, ...delta.productOverrides[prod.sku] }
              : prod
          );
        }
        if (delta.customerOverrides) {
          base.customers = base.customers.map((cust) =>
            delta.customerOverrides?.[cust.customerId]
              ? { ...cust, ...delta.customerOverrides[cust.customerId] }
              : cust
          );
        }
        if (delta.userRoleOverrides) {
          base.users = base.users.map((u) =>
            delta.userRoleOverrides[u.userId]
              ? { ...u, role: delta.userRoleOverrides[u.userId] }
              : u
          );
        }
        if (Array.isArray(delta.workflows) && delta.workflows.length > 0) {
          base.workflows = delta.workflows;
        }
        if (Array.isArray(delta.auditLogs) && delta.auditLogs.length > 0) {
          base.auditLogs = delta.auditLogs;
        }
      }
    }
  } catch {
    // Fallback cleanly to fresh seeded store
  }

  memoryStore = base;
  return memoryStore;
}

function saveStore(store: LocalStore): void {
  memoryStore = store;
  try {
    const orderOverrides: Record<number, Partial<LocalOrder>> = {};
    const createdOrders: LocalOrder[] = [];
    for (const ord of store.orders) {
      if (ord.isCreated) {
        createdOrders.push(ord);
      } else if (ord.isMutated) {
        orderOverrides[ord.orderNumber] = {
          status: ord.status,
          refundStatus: ord.refundStatus,
          refundedAt: ord.refundedAt,
          refundedBy: ord.refundedBy,
          refundReason: ord.refundReason,
          deliveredAt: ord.deliveredAt,
          delayDays: ord.delayDays,
          isMutated: true,
        };
      }
    }

    const txOverrides: Record<string, Partial<LocalTransaction>> = {};
    const createdTransactions: LocalTransaction[] = [];
    for (const tx of store.transactions) {
      if (tx.isCreated) {
        createdTransactions.push(tx);
      } else if (tx.isMutated) {
        txOverrides[tx.transactionId] = {
          status: tx.status,
          failureReason: tx.failureReason,
          failureCode: tx.failureCode,
          isMutated: true,
        };
      }
    }

    const productOverrides: Record<string, Partial<LocalProduct>> = {};
    for (const prod of store.products) {
      if (prod.isMutated) {
        productOverrides[prod.sku] = {
          stockQuantity: prod.stockQuantity,
          totalSold: prod.totalSold,
          totalRevenue: prod.totalRevenue,
          status: prod.status,
          isMutated: true,
        };
      }
    }

    const customerOverrides: Record<string, Partial<LocalCustomer>> = {};
    for (const cust of store.customers) {
      if (cust.isMutated) {
        customerOverrides[cust.customerId] = {
          totalOrders: cust.totalOrders,
          lifetimeValue: cust.lifetimeValue,
          isMutated: true,
        };
      }
    }

    const userRoleOverrides: Record<string, UserRole> = {};
    store.users.forEach((u) => {
      userRoleOverrides[u.userId] = u.role;
    });
    const delta: LocalDelta = {
      schemaVersion: SCHEMA_VERSION,
      orderOverrides,
      createdOrders: createdOrders.length > 0 ? createdOrders : undefined,
      txOverrides: Object.keys(txOverrides).length > 0 ? txOverrides : undefined,
      createdTransactions: createdTransactions.length > 0 ? createdTransactions : undefined,
      productOverrides: Object.keys(productOverrides).length > 0 ? productOverrides : undefined,
      customerOverrides: Object.keys(customerOverrides).length > 0 ? customerOverrides : undefined,
      userRoleOverrides,
      workflows: store.workflows.slice(0, 60).map(compactWorkflowForStorage),
      auditLogs: store.auditLogs.slice(0, 120),
    };
    localStorage.setItem(DELTA_KEY, JSON.stringify(delta));
  } catch (err) {
    console.warn('Could not persist local delta store:', err);
  }
}

export function getLocalUserForRole(role: UserRole): LocalUser {
  const store = loadStore();
  return store.users.find((u) => u.role === role) || store.users[0];
}

export function getActiveFallbackUser(): LocalUser {
  const savedRole = (localStorage.getItem('nexus_fallback_role') as UserRole) || 'ANALYST';
  return getLocalUserForRole(savedRole);
}

export function setActiveFallbackRole(role: UserRole): LocalUser {
  localStorage.setItem('nexus_fallback_role', role);
  return getLocalUserForRole(role);
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

function extractOrderNumber(text: string): number | undefined {
  const explicit = text.match(/(?:order\s*(?:id|number|no\.?)?\s*#?\s*|#)(\d{3,6})\b/i);
  if (explicit) return Number(explicit[1]);
  const ctx = text.match(/\b(?:refund|reimburse|mark|set|update|change|cancel|ship|deliver)\b[^₹\d]*\b(1\d{3})\b/i);
  if (ctx) return Number(ctx[1]);
  return undefined;
}

function extractAmountThreshold(text: string): number | undefined {
  const m = text.match(/(?:above|over|greater than|more than|>)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i);
  if (m) return Number(m[1].replace(/,/g, '')) || undefined;
  return undefined;
}

function extractMonth(text: string): number | undefined {
  const months: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
    may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8, september: 9,
    sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  };
  for (const [k, v] of Object.entries(months)) {
    if (new RegExp(`\\b${k}\\b`, 'i').test(text)) return v;
  }
  return undefined;
}

function extractTransactionId(text: string): string | undefined {
  const m = text.match(/\b(TXN-\d{3,8})\b/i);
  return m ? m[1].toUpperCase() : undefined;
}

function extractSku(text: string): string | undefined {
  const m = text.match(/\b((?:NX-[A-Z]{2,4}-|SKU-)\d{2,6})\b/i);
  return m ? m[1].toUpperCase() : undefined;
}

function extractRestockQty(text: string): number {
  const m = text.match(/(?:\+|by\s+)(\d{1,4})\b/i) || text.match(/\b(\d{1,4})\s*(?:units?|pcs?|items?)\b/i);
  return m ? Math.min(500, Math.max(1, Number(m[1]))) : 25;
}

function extractCategory(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/\bcloud|licenses?\b/.test(lower)) return 'Cloud & Licenses';
  if (/\bnetwork(?:ing)?|hardware|switch|router\b/.test(lower)) return 'Networking Hardware';
  if (/\bsecurity|firewall|appliances?\b/.test(lower)) return 'Security Appliances';
  if (/\bcompute|storage|server|nvme\b/.test(lower)) return 'Compute & Storage';
  if (/\bperipherals?|workspace|headset|display|keyboard\b/.test(lower)) return 'Workspace Peripherals';
  return undefined;
}

function formatTargetResourceLocal(filters: Record<string, unknown>, entity: string): string {
  if (filters.orderNumber) return `Order #${String(filters.orderNumber)}`;
  if (filters.transactionId) return `Transaction ${String(filters.transactionId)}`;
  if (filters.sku) return `SKU ${String(filters.sku)}`;
  return entity;
}

interface LocalPlan {
  status: 'ready' | 'needs_clarification' | 'unsupported';
  intent: string;
  workflowName: string;
  entity: 'transactions' | 'orders' | 'products' | 'customers' | 'sales' | 'none';
  dynamicView: DynamicViewType;
  assistantMessage: string;
  clarificationQuestion?: string | null;
  filters: Record<string, unknown>;
  actions: string[];
}

function interpretLocal(
  instruction: string,
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  previousPlan?: Record<string, unknown> | null
): LocalPlan {
  const text = instruction.trim();
  const lower = text.toLowerCase();
  const lastAssistant = [...conversationHistory].reverse().find((m) => m.role === 'assistant')?.content || '';
  const prevFilters = (previousPlan?.filters as Record<string, unknown>) || {};

  if (previousPlan && previousPlan.intent === 'investigate_payments' && lastAssistant.toLowerCase().includes('only today')) {
    const onlyToday = /\btoday\b/i.test(lower);
    const wantsAll = /\ball\b/i.test(lower);
    if (onlyToday || wantsAll) {
      return {
        status: 'ready' as const,
        intent: 'investigate_payments',
        workflowName: onlyToday ? "Today's Failed Payment Investigation" : 'All Failed Payments Investigation',
        entity: 'transactions' as const,
        dynamicView: 'payment_investigation' as DynamicViewType,
        assistantMessage: onlyToday ? "Got it. I'll filter today's failed payments and summarize the findings." : "Understood. I'll review all failed payments.",
        filters: { ...prevFilters, status: 'failed', dateRange: onlyToday ? 'today' : 'all' },
        actions: ['fetch_transactions', 'calculate_statistics', 'generate_report'],
      };
    }
  }

  if (
    previousPlan &&
    (previousPlan.entity === 'transactions' || previousPlan.intent === 'investigate_payments') &&
    /\b(group|by reason|by gateway|by method|by payment method)\b/i.test(lower)
  ) {
    const groupBy = /\bgateway\b/i.test(lower)
      ? 'gateway'
      : /\bmethod\b/i.test(lower)
      ? 'paymentMethod'
      : 'failureReason';
    const label = groupBy === 'failureReason' ? 'failure reason' : groupBy === 'paymentMethod' ? 'payment method' : 'gateway';
    return {
      status: 'ready' as const,
      intent: 'investigate_payments',
      workflowName: `Grouped Payment Analysis (${label})`,
      entity: 'transactions' as const,
      dynamicView: 'payment_investigation' as DynamicViewType,
      assistantMessage: `I'll reuse your previous payment filter and group the records by ${label}.`,
      filters: { ...prevFilters, status: prevFilters.status || 'failed', groupBy },
      actions: ['fetch_transactions', 'group_transactions', 'calculate_statistics', 'generate_report'],
    };
  }

  const m = extractMonth(text);
  if (previousPlan && previousPlan.intent === 'sales_report' && lastAssistant.toLowerCase().includes('which month') && m) {
    const label = new Date(2026, m - 1, 1).toLocaleString('en-US', { month: 'long' });
    return {
      status: 'ready' as const,
      intent: 'sales_report',
      workflowName: `${label} Sales Performance Report`,
      entity: 'sales' as const,
      dynamicView: 'sales_report' as DynamicViewType,
      assistantMessage: `I'll compile the ${label} sales report with daily revenue trends and product contributions.`,
      filters: { dateRange: 'month', month: m },
      actions: ['calculate_sales', 'calculate_statistics', 'generate_report'],
    };
  }

  // Retry failed payment ("Retry transaction TXN-90001")
  const explicitTxnId = extractTransactionId(text);
  if (/\b(retry|reprocess|reattempt|re-attempt|recover)\b/i.test(lower) && (explicitTxnId || /\b(payment|transaction|txn)\b/i.test(lower))) {
    if (!explicitTxnId) {
      return {
        status: 'needs_clarification' as const,
        intent: 'retry_payment',
        workflowName: 'Retry Failed Payment',
        entity: 'transactions' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: 'Which transaction ID would you like me to retry?',
        clarificationQuestion: 'Provide a transaction ID such as TXN-90001.',
        filters: {},
        actions: [],
      };
    }
    return {
      status: 'ready' as const,
      intent: 'retry_payment',
      workflowName: `Retry Payment ${explicitTxnId}`,
      entity: 'transactions' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: `I'll look up ${explicitTxnId}, verify permissions, and stage the payment retry.`,
      filters: { transactionId: explicitTxnId },
      actions: ['fetch_transactions', 'retry_payment'],
    };
  }

  // Restock product ("Restock NX-PER-001 by 25 units" or "Restock low stock products")
  if (/\b(restock|replenish|refill|add stock)\b/i.test(lower)) {
    const sku = extractSku(text);
    const restockQuantity = extractRestockQty(text);
    const lowStockOnly = !sku && /\b(low[- ]stock|all|running low|shortage)\b/i.test(lower);
    if (!sku && !lowStockOnly) {
      return {
        status: 'needs_clarification' as const,
        intent: 'restock_product',
        workflowName: 'Restock Catalog Inventory',
        entity: 'products' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: 'Which product SKU should I restock, or should I restock all low-stock items?',
        clarificationQuestion: 'Provide a SKU (for example, NX-PER-001) or ask to "restock all low stock products".',
        filters: {},
        actions: [],
      };
    }
    return {
      status: 'ready' as const,
      intent: 'restock_product',
      workflowName: sku ? `Restock ${sku} (+${restockQuantity})` : `Restock Low-Stock Products (+${restockQuantity})`,
      entity: 'products' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: sku
        ? `I'll verify current stock for ${sku} and prepare to add ${restockQuantity} units.`
        : `I'll locate all low-stock products and prepare to add ${restockQuantity} units each.`,
      filters: { sku, lowStockOnly, restockQuantity },
      actions: ['fetch_products', 'restock_product'],
    };
  }

  if (/\b(refund|reimburse|reimbursement|money back|chargeback)\b/i.test(lower)) {
    const orderNumber = extractOrderNumber(text);
    if (!orderNumber) {
      return {
        status: 'needs_clarification' as const,
        intent: 'refund_order',
        workflowName: 'Order Refund Request',
        entity: 'orders' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: 'Which order number would you like me to review for a refund?',
        clarificationQuestion: 'Please provide the order number (for example, Order 1024).',
        filters: {},
        actions: [],
      };
    }
    return {
      status: 'ready' as const,
      intent: 'refund_order',
      workflowName: `Refund for Order #${orderNumber}`,
      entity: 'orders' as const,
      dynamicView: 'refund_execution' as DynamicViewType,
      assistantMessage: `I understand. I'll look up Order #${orderNumber}, verify permissions, and prepare the refund.`,
      filters: { orderNumber, refundReason: 'Requested via NEXUS Intent Studio' },
      actions: ['fetch_orders', 'execute_refund'],
    };
  }

  const isStatusUpdate =
    (/\b(update|mark|set|change|move|switch)\b/i.test(lower) &&
      (/\border\b/i.test(lower) || /\b(delivered|shipped|processing|delayed|cancelled|dispatched|completed)\b/i.test(lower))) ||
    /\b(dispatch|cancel)\s+order\b/i.test(lower);
  if (isStatusUpdate) {
    const orderNumber = extractOrderNumber(text);
    const raw = lower.match(/\b(delivered|completed|shipped|dispatched|processing|delayed|late|cancelled|canceled)\b/)?.[1] || 'delivered';
    if (!orderNumber) {
      return {
        status: 'needs_clarification' as const,
        intent: 'update_order_status',
        workflowName: 'Update Order Status',
        entity: 'orders' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: 'Which order number should I update?',
        clarificationQuestion: 'Please include the order number (for example, Order 1005).',
        filters: {},
        actions: [],
      };
    }
    const norm: Record<string, LocalOrder['status']> = {
      delivered: 'delivered', completed: 'delivered', shipped: 'shipped', dispatched: 'shipped',
      processing: 'processing', delayed: 'delayed', late: 'delayed', cancelled: 'cancelled', canceled: 'cancelled',
    };
    const newStatus = norm[raw] || 'delivered';
    return {
      status: 'ready' as const,
      intent: 'update_order_status',
      workflowName: `Update Order #${orderNumber} to ${newStatus}`,
      entity: 'orders' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: `I'll locate Order #${orderNumber} and prepare the status update to "${newStatus}".`,
      filters: { orderNumber, newStatus },
      actions: ['fetch_orders', 'update_order_status'],
    };
  }

  // Low-stock or filtered catalog inventory queries (before broad product compare)
  const explicitSku = extractSku(text);
  const category = extractCategory(text);
  if (
    /\b(low[- ]stock|out of stock|reorder|inventory|stock levels?)\b/i.test(lower) ||
    explicitSku ||
    (category && !/\bcompare|top|highest\b/i.test(lower))
  ) {
    const lowStockOnly = /\b(low[- ]stock|out of stock|reorder|running low)\b/i.test(lower);
    return {
      status: 'ready' as const,
      intent: 'query_products',
      workflowName: explicitSku
        ? `Product ${explicitSku} Lookup`
        : lowStockOnly
        ? 'Low-Stock Inventory Watch'
        : category
        ? `${category} Catalog Overview`
        : 'Product Inventory Overview',
      entity: 'products' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: lowStockOnly
        ? "I'll inspect the catalog for low-stock products requiring replenishment."
        : "I'll query matching product records with real-time stock and revenue details.",
      filters: { sku: explicitSku, lowStockOnly, category, limit: 25 },
      actions: ['fetch_products', 'calculate_statistics'],
    };
  }

  if (/\b(payment|payments|transaction|transactions|charges?|payouts?)\b/i.test(lower) || /\b(fail|failed|failing|failure|failures|declined|errors?)\b/i.test(lower)) {
    const hasToday = /\btoday\b/i.test(lower);
    const hasYesterday = /\byesterday\b/i.test(lower);
    const hasWeek = /\b(week|7 days)\b/i.test(lower);
    const minAmount = extractAmountThreshold(text);
    const gateway = lower.match(/\b(razorpay|stripe|payu|cashfree)\b/i)?.[1];
    const paymentMethod = lower.match(/\b(upi|credit card|debit card|netbanking|wallet)\b/i)?.[1];
    const compareMethodsOrGateways =
      /\b(compare|breakdown|distribution|across)\b/i.test(lower) &&
      /\b(method|methods|gateway|gateways|channel|channels|upi|card)\b/i.test(lower);
    const groupBy = /\b(method|methods|upi|channel|channels)\b/i.test(lower)
      ? 'paymentMethod'
      : /\b(gateway|gateways)\b/i.test(lower)
      ? 'gateway'
      : 'failureReason';
    const hasFailedWord = /\b(fail|failed|failing|failure|failures|declined|errors?)\b/i.test(lower);
    const mentionsReason = /\b(reason|reasons|why|cause|caused|increased|spike|group|investigate|report|breakdown|diagnose|explain|analyse|analyze|compare)\b/i.test(lower);

    if (!hasToday && !hasYesterday && !hasWeek && !minAmount && !mentionsReason && !gateway && !paymentMethod && !compareMethodsOrGateways && hasFailedWord) {
      return {
        status: 'needs_clarification' as const,
        intent: 'investigate_payments',
        workflowName: 'Failed Payments Inquiry',
        entity: 'transactions' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: "Sure. Would you like to see all failed payments or only today's?",
        clarificationQuestion: 'Reply with "Only today" or "All failed payments".',
        filters: { status: 'failed' },
        actions: ['fetch_transactions'],
      };
    }

    const statusFilter = compareMethodsOrGateways && !hasFailedWord ? undefined : 'failed';
    const dateRange = hasToday
      ? 'today'
      : hasYesterday
      ? 'yesterday'
      : hasWeek
      ? 'last_7_days'
      : minAmount || gateway || paymentMethod || compareMethodsOrGateways
      ? 'all'
      : 'today';
    const gwLabel = gateway ? gateway.charAt(0).toUpperCase() + gateway.slice(1).toLowerCase() : undefined;
    const pmLabel = paymentMethod
      ? paymentMethod.toUpperCase() === 'UPI'
        ? 'UPI'
        : paymentMethod
            .split(' ')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ')
      : undefined;

    return {
      status: 'ready' as const,
      intent: 'investigate_payments',
      workflowName: compareMethodsOrGateways
        ? groupBy === 'paymentMethod'
          ? 'Payment Method Performance Breakdown'
          : 'Payment Gateway Performance Breakdown'
        : minAmount
        ? `High-Value Failed Transactions (> ₹${minAmount.toLocaleString('en-IN')})`
        : gwLabel
        ? `${gwLabel} Failed Payment Investigation`
        : "Today's Failed Payment Investigation",
      entity: 'transactions' as const,
      dynamicView: 'payment_investigation' as DynamicViewType,
      assistantMessage: compareMethodsOrGateways
        ? `I'll analyze transaction volume and failure performance across ${groupBy === 'paymentMethod' ? 'payment methods' : 'gateways'}.`
        : minAmount
        ? `I understand. I'll filter failed transactions above ₹${minAmount.toLocaleString('en-IN')} and organize the failure breakdown.`
        : `I understand. I'll review ${dateRange === 'today' ? "today's" : 'matching'} failed payments, group them by ${
            groupBy === 'gateway' ? 'gateway' : groupBy === 'paymentMethod' ? 'payment method' : 'failure reason'
          }, and compile an investigation report.`,
      filters: { status: statusFilter, dateRange, minAmount, gateway: gwLabel, paymentMethod: pmLabel, groupBy },
      actions: ['fetch_transactions', 'group_transactions', 'calculate_statistics', 'generate_report'],
    };
  }

  if (/\b(delay|delayed|late|overdue|behind schedule|stuck|late shipments?)\b/i.test(lower)) {
    return {
      status: 'ready' as const,
      intent: 'find_delayed_orders',
      workflowName: 'Delayed Orders & Impacted Customers',
      entity: 'orders' as const,
      dynamicView: 'delayed_orders' as DynamicViewType,
      assistantMessage: "I'll search for delayed orders, identify the affected customers, and calculate delivery delays.",
      filters: { status: 'delayed' },
      actions: ['find_delayed_orders', 'calculate_statistics'],
    };
  }

  if (/\b(compare|top|highest[- ]revenue|highest[- ]earning|best[- ]selling|earn the most|most revenue|top performers|skus?|products?)\b/i.test(lower)) {
    const limit = /\b(five|top\s*5|5)\b/i.test(lower) ? 5 : 3;
    return {
      status: 'ready' as const,
      intent: 'compare_products',
      workflowName: `Top ${limit} Product Revenue Comparison`,
      entity: 'products' as const,
      dynamicView: 'product_comparison' as DynamicViewType,
      assistantMessage: `I'll retrieve product revenue and unit volume from the catalog and compare the top ${limit} performers.`,
      filters: { limit },
      actions: ['compare_products', 'calculate_statistics'],
    };
  }

  if (/\b(sales|revenue)\b/i.test(lower) && /\b(report|monthly|summary|performance|november|october|december)\b/i.test(lower)) {
    if (!m && /\bmonthly\b/i.test(lower) && !/\bthis month\b/i.test(lower)) {
      return {
        status: 'needs_clarification' as const,
        intent: 'sales_report',
        workflowName: 'Monthly Sales Report',
        entity: 'sales' as const,
        dynamicView: 'none' as DynamicViewType,
        assistantMessage: 'Which month should I use for this report?',
        clarificationQuestion: 'Specify a month name, such as "November".',
        filters: {},
        actions: [],
      };
    }
    const targetMonth = m || new Date().getMonth() + 1;
    const monthLabel = new Date(2026, targetMonth - 1, 1).toLocaleString('en-US', { month: 'long' });
    return {
      status: 'ready' as const,
      intent: 'sales_report',
      workflowName: `${monthLabel} Sales Performance Report`,
      entity: 'sales' as const,
      dynamicView: 'sales_report' as DynamicViewType,
      assistantMessage: `I'll aggregate settled sales transactions and product contributions for ${monthLabel} and prepare your report.`,
      filters: { dateRange: 'month', month: targetMonth },
      actions: ['calculate_sales', 'calculate_statistics', 'generate_report'],
    };
  }

  if (/\bcustomers?\b/i.test(lower)) {
    const segment = /\benterprise\b/i.test(lower)
      ? 'Enterprise'
      : /\bmid[- ]market\b/i.test(lower)
      ? 'Mid-Market'
      : /\bsmb\b/i.test(lower)
      ? 'SMB'
      : undefined;
    const cityMatch = text.match(/\b(Bengaluru|Mumbai|Hyderabad|Pune|Gurugram|Chennai|Ahmedabad|New Delhi|Kolkata|Noida)\b/i);
    const topMatch = lower.match(/\btop\s+(\d{1,2})\b/);
    const limit = topMatch ? Number(topMatch[1]) : 25;
    return {
      status: 'ready' as const,
      intent: 'query_customers',
      workflowName: segment ? `${segment} Customers Overview` : 'Customer Account Overview',
      entity: 'customers' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: segment
        ? `I'll retrieve ${segment} customer accounts ranked by lifetime value.`
        : "I'll retrieve customer records ranked by lifetime value.",
      filters: { segment, city: cityMatch?.[1], limit },
      actions: ['fetch_customers'],
    };
  }

  if (/\borders?\b/i.test(lower)) {
    const orderNumber = extractOrderNumber(text);
    const minAmount = extractAmountThreshold(text);
    const statusMatch = lower.match(/\b(delivered|shipped|processing|delayed|refunded|cancelled)\b/);
    const topMatch = lower.match(/\btop\s+(\d{1,2})\b/);
    const limit = topMatch ? Number(topMatch[1]) : 25;
    return {
      status: 'ready' as const,
      intent: 'query_orders',
      workflowName: orderNumber
        ? `Order #${orderNumber} Lookup`
        : minAmount
        ? `Orders Over ₹${minAmount.toLocaleString('en-IN')}`
        : statusMatch
        ? `${statusMatch[1].charAt(0).toUpperCase() + statusMatch[1].slice(1)} Orders Overview`
        : 'Recent Orders Overview',
      entity: 'orders' as const,
      dynamicView: 'generic_results' as DynamicViewType,
      assistantMessage: orderNumber
        ? `I'll retrieve the full record for Order #${orderNumber}.`
        : "I'll retrieve matching customer orders with live operational status.",
      filters: { orderNumber, minAmount, status: statusMatch?.[1], limit },
      actions: ['fetch_orders', 'calculate_statistics'],
    };
  }

  return {
    status: 'unsupported' as const,
    intent: 'unsupported_request',
    workflowName: 'Unsupported Objective',
    entity: 'none' as const,
    dynamicView: 'none' as DynamicViewType,
    assistantMessage:
      'I can help you investigate failed payments, retry a TXN, compare product revenue or payment methods, check or restock low-stock inventory, generate monthly sales reports, track delayed orders, update order status, or process authorized refunds.',
    filters: {},
    actions: [],
  };
}

const ACTION_META: Record<string, { name: string; description: string; perms: string[]; write?: boolean }> = {
  fetch_transactions: { name: 'Fetch Transactions', description: 'Retrieves payment transaction records matching scope and limits.', perms: ['read:transactions'] },
  group_transactions: { name: 'Analyse Failures', description: 'Groups transactions by failure reason, method, or gateway.', perms: ['analyze:data'] },
  fetch_orders: { name: 'Fetch Order Details', description: 'Retrieves order records by order number or status.', perms: ['read:orders'] },
  fetch_products: { name: 'Fetch Products', description: 'Retrieves catalog pricing, stock levels, and SKUs.', perms: ['read:products'] },
  fetch_customers: { name: 'Fetch Customer Accounts', description: 'Retrieves customer accounts ranked by lifetime value.', perms: ['read:customers'] },
  find_delayed_orders: { name: 'Find Delayed Shipments', description: 'Queries delayed orders ranked by delay duration.', perms: ['read:orders'] },
  compare_products: { name: 'Compare Top Products', description: 'Ranks products by gross revenue, units sold, and margin.', perms: ['analyze:data'] },
  calculate_sales: { name: 'Aggregate Monthly Sales', description: 'Aggregates daily revenue and product contribution for the period.', perms: ['analyze:data'] },
  calculate_statistics: { name: 'Compute Key Metrics', description: 'Calculates summary totals, averages, and failure rates.', perms: ['analyze:data'] },
  generate_report: { name: 'Verify & Compile Summary', description: 'Synthesizes findings into a structured executive report.', perms: ['report:generate'] },
  update_order_status: { name: 'Update Order Status', description: 'Modifies order fulfillment status after confirmation.', perms: ['write:order_status'], write: true },
  execute_refund: { name: 'Process Order Refund', description: 'Records an order refund with post-execution verification.', perms: ['write:refund'], write: true },
  retry_payment: { name: 'Retry Failed Payment', description: 'Re-attempts settlement for a failed transaction after confirmation.', perms: ['write:order_status'], write: true },
  restock_product: { name: 'Restock Inventory', description: 'Increases available SKU stock units with post-execution verification.', perms: ['write:order_status'], write: true },
};

function executeLocalPlan(
  store: LocalStore,
  user: LocalUser,
  instruction: string,
  plan: LocalPlan,
  conversationContext: Array<{ role: 'user' | 'assistant'; content: string }>,
  confirmed: boolean,
  existingWorkflowId?: string
): WorkflowExecution {
  const workflowId = existingWorkflowId || createId('WF');
  const nowIso = new Date().toISOString();

  if (plan.status === 'needs_clarification' || plan.status === 'unsupported') {
    const wf: WorkflowExecution = {
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode: 'demo_fallback',
      status: plan.status === 'needs_clarification' ? 'needs_clarification' : 'failed',
      assistantMessage: plan.assistantMessage,
      clarificationQuestion: plan.clarificationQuestion || null,
      dynamicView: 'none',
      plan: plan as unknown as WorkflowExecution['plan'],
      stages: [
        {
          key: 'understand',
          label: 'Understanding request',
          status: plan.status === 'needs_clarification' ? 'completed' : 'failed',
          detail: plan.assistantMessage,
          timestamp: nowIso,
        },
      ],
      results: {},
      summary: plan.assistantMessage,
      actionCount: 0,
      executionTimeMs: 18,
      conversationContext,
      createdAt: nowIso,
      completedAt: nowIso,
    };

    store.workflows.unshift(wf);
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: [],
      decision: plan.status === 'needs_clarification' ? 'CLARIFICATION' : 'FAILED',
      reason: plan.assistantMessage,
      targetResource: plan.entity !== 'none' ? plan.entity : 'workspace',
      verificationStatus: 'NOT_APPLICABLE',
      timestamp: nowIso,
    });
    saveStore(store);
    return wf;
  }

  const userPerms = ROLE_CAPABILITIES[user.role].permissions;
  const steps: PlannedStep[] = plan.actions.map((actionId, idx) => {
    const meta = ACTION_META[actionId] || { name: actionId, description: '', perms: [] };
    return {
      order: idx + 1,
      actionId,
      name: meta.name,
      description: meta.description,
      category: meta.write ? 'write' : actionId === 'generate_report' ? 'reporting' : 'read',
      requiredPermissions: meta.perms,
      requiresConfirmation: Boolean(meta.write),
      permitted: meta.perms.every((p) => userPerms.includes(p)),
    };
  });

  const blockedStep = steps.find((s) => !s.permitted);
  const filters = plan.filters as Record<string, unknown>;

  const stages: ExecutionStage[] = [
    { key: 'understand', label: 'Understanding request', status: 'completed', detail: `Interpreted objective "${plan.workflowName}".`, timestamp: nowIso },
    { key: 'resources', label: 'Identifying application resources', status: 'completed', detail: `Selected ${plan.entity} dataset.`, timestamp: nowIso },
    { key: 'plan', label: 'Generating workflow', status: 'completed', detail: `Sequenced ${steps.map((s) => s.name).join(' -> ')}.`, timestamp: nowIso },
    { key: 'permissions', label: 'Validating permissions', status: 'pending', detail: 'Checking role authorization.', timestamp: nowIso },
    { key: 'execute', label: 'Executing approved actions', status: 'pending', detail: 'Awaiting permission check.', timestamp: nowIso },
    { key: 'verify', label: 'Verifying results', status: 'pending', detail: 'Awaiting execution.', timestamp: nowIso },
  ];

  // Look up target entities if applicable
  const orderNumber = filters.orderNumber ? Number(filters.orderNumber) : undefined;
  const transactionId = filters.transactionId ? String(filters.transactionId).toUpperCase() : undefined;
  const skuFilter = filters.sku ? String(filters.sku).toUpperCase() : undefined;
  const matchedOrders = orderNumber
    ? store.orders.filter((o) => o.orderNumber === orderNumber)
    : [];
  const matchedTransactions = transactionId
    ? store.transactions.filter((t) => t.transactionId.toUpperCase() === transactionId)
    : [];
  const matchedProducts = skuFilter
    ? store.products.filter((p) => p.sku.toUpperCase() === skuFilter)
    : filters.lowStockOnly
    ? store.products.filter((p) => p.status === 'low_stock' || p.stockQuantity < 15)
    : [];

  if (blockedStep) {
    const rejectionMsg =
      blockedStep.actionId === 'execute_refund' || blockedStep.actionId === 'simulate_refund'
        ? `You don't have permission to issue refunds with your current role (${user.role}). A Manager or Administrator needs to approve this operation.`
        : `Your current role (${user.role}) does not have permission to ${blockedStep.name.toLowerCase()}.`;

    stages[3] = { key: 'permissions', label: 'Validating permissions', status: 'blocked', detail: rejectionMsg, timestamp: nowIso };
    stages[4] = { key: 'execute', label: 'Executing approved actions', status: 'blocked', detail: `Blocked restricted action: ${blockedStep.actionId}.`, timestamp: nowIso };
    stages[5] = { key: 'verify', label: 'Verifying results', status: 'blocked', detail: 'Operation halted before state modification.', timestamp: nowIso };

    const rejectedWf: WorkflowExecution = {
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode: 'demo_fallback',
      status: 'rejected',
      assistantMessage: rejectionMsg,
      dynamicView: plan.dynamicView,
      plan: { intent: plan.intent, workflowName: plan.workflowName, entity: plan.entity, filters, steps, requiresConfirmation: true, hasPermissionBlock: true },
      stages,
      results: {
        orders: matchedOrders as unknown as Array<Record<string, unknown>>,
        transactions: matchedTransactions as unknown as Array<Record<string, unknown>>,
        products: matchedProducts as unknown as Array<Record<string, unknown>>,
        blockedAction: blockedStep.actionId,
      },
      summary: rejectionMsg,
      actionCount: steps.length,
      executionTimeMs: 24,
      conversationContext,
      createdAt: nowIso,
      completedAt: nowIso,
    };

    store.workflows.unshift(rejectedWf);
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      intent: plan.intent,
      actionIds: steps.map((s) => s.actionId),
      decision: 'REJECTED',
      reason: rejectionMsg,
      targetResource: formatTargetResourceLocal(filters, plan.entity),
      verificationStatus: 'NOT_APPLICABLE',
      timestamp: nowIso,
    });
    saveStore(store);
    return rejectedWf;
  }

  stages[3] = { key: 'permissions', label: 'Validating permissions', status: 'completed', detail: `Verified ${user.role} role authorization for all ${steps.length} step(s).`, timestamp: nowIso };

  const requiresConfirm = steps.some((s) => s.requiresConfirmation);
  if (requiresConfirm && !confirmed) {
    let notFoundMsg: string | null = null;
    if (orderNumber && matchedOrders.length === 0) {
      notFoundMsg = `I couldn't find Order #${orderNumber} in the workspace records.`;
    } else if (transactionId && matchedTransactions.length === 0) {
      notFoundMsg = `I couldn't find Transaction ${transactionId} in the workspace records.`;
    } else if (plan.intent === 'restock_product' && matchedProducts.length === 0) {
      notFoundMsg = skuFilter
        ? `I couldn't find product SKU ${skuFilter} in the catalog.`
        : 'No low-stock products currently require restocking.';
    }

    if (notFoundMsg) {
      stages[4] = { key: 'execute', label: 'Executing approved actions', status: 'failed', detail: notFoundMsg, timestamp: nowIso };
      const failedWf: WorkflowExecution = {
        workflowId,
        userId: user.userId,
        userEmail: user.email,
        userRole: user.role,
        instruction,
        workflowName: plan.workflowName,
        intentType: plan.intent,
        mode: 'demo_fallback',
        status: 'failed',
        assistantMessage: notFoundMsg,
        dynamicView: 'none',
        plan: { intent: plan.intent, workflowName: plan.workflowName, entity: plan.entity, filters, steps, requiresConfirmation: true },
        stages,
        results: {},
        summary: notFoundMsg,
        actionCount: steps.length,
        executionTimeMs: 20,
        conversationContext,
        createdAt: nowIso,
        completedAt: nowIso,
      };
      store.workflows.unshift(failedWf);
      store.auditLogs.unshift({
        auditId: createId('AUD'),
        workflowId,
        userId: user.userId,
        userEmail: user.email,
        userRole: user.role,
        instruction,
        intent: plan.intent,
        actionIds: steps.map((s) => s.actionId),
        decision: 'FAILED',
        reason: notFoundMsg,
        targetResource: formatTargetResourceLocal(filters, plan.entity),
        verificationStatus: 'FAILED',
        timestamp: nowIso,
      });
      saveStore(store);
      return failedWf;
    }

    const ord = matchedOrders[0];
    const tx = matchedTransactions[0];
    const prod = matchedProducts[0];
    const confirmMsg = ord
      ? `I found Order #${ord.orderNumber} (${ord.customerName}, ₹${ord.totalAmount.toLocaleString('en-IN')}, currently "${ord.status}"). Please confirm before I execute this change.`
      : tx
      ? `I found Transaction ${tx.transactionId} (${tx.customerName}, ₹${tx.amount.toLocaleString('en-IN')}, currently "${tx.status}"). Please confirm before retrying payment.`
      : matchedProducts.length > 1
      ? `I found ${matchedProducts.length} low-stock product(s) requiring replenishment (+${Number(filters.restockQuantity || 25)} units each). Please confirm before updating inventory.`
      : prod
      ? `I found ${prod.name} (${prod.sku}, current stock ${prod.stockQuantity} units). Please confirm before adding +${Number(filters.restockQuantity || 25)} units.`
      : 'Please review the proposed plan and confirm before execution.';
    stages[4] = { key: 'execute', label: 'Executing approved actions', status: 'pending', detail: 'Awaiting explicit operator confirmation.', timestamp: nowIso };

    const stagedWf: WorkflowExecution = {
      workflowId,
      userId: user.userId,
      userEmail: user.email,
      userRole: user.role,
      instruction,
      workflowName: plan.workflowName,
      intentType: plan.intent,
      mode: 'demo_fallback',
      status: 'awaiting_confirmation',
      assistantMessage: confirmMsg,
      dynamicView: plan.dynamicView,
      plan: { intent: plan.intent, workflowName: plan.workflowName, entity: plan.entity, filters, steps, requiresConfirmation: true },
      stages,
      results: {
        orders: matchedOrders as unknown as Array<Record<string, unknown>>,
        transactions: matchedTransactions as unknown as Array<Record<string, unknown>>,
        products: matchedProducts as unknown as Array<Record<string, unknown>>,
      },
      summary: confirmMsg,
      actionCount: steps.length,
      executionTimeMs: 22,
      conversationContext,
      createdAt: nowIso,
      completedAt: null,
    };
    store.workflows.unshift(stagedWf);
    saveStore(store);
    return stagedWf;
  }

  // Execute actions against the local store
  const results: WorkflowExecution['results'] = {};
  let summary = plan.assistantMessage;
  let verifyDetail = 'All workflow outputs verified.';

  if (plan.intent === 'investigate_payments') {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const dateRange = String(filters.dateRange || 'today');
    const minAmount = filters.minAmount ? Number(filters.minAmount) : undefined;
    const statusFilter = filters.status ? String(filters.status) : undefined;
    const gwFilter = filters.gateway ? String(filters.gateway).toLowerCase() : undefined;
    const pmFilter = filters.paymentMethod ? String(filters.paymentMethod).toLowerCase() : undefined;
    const groupBy = String(filters.groupBy || 'failureReason');

    const windowTxs = store.transactions.filter((tx) => {
      const t = new Date(tx.createdAt).getTime();
      if (dateRange === 'today') return t >= startOfToday;
      if (dateRange === 'yesterday') return t >= startOfToday - 86400000 && t < startOfToday;
      if (dateRange === 'last_7_days') return t >= now.getTime() - 7 * 86400000;
      return true;
    });

    const filteredTxs = windowTxs.filter((tx) => {
      if (statusFilter && tx.status !== statusFilter) return false;
      if (minAmount !== undefined && tx.amount < minAmount) return false;
      if (gwFilter && !tx.gateway.toLowerCase().includes(gwFilter)) return false;
      if (pmFilter && !tx.paymentMethod.toLowerCase().includes(pmFilter)) return false;
      return true;
    });

    const reasonMap = new Map<string, { count: number; totalAmount: number }>();
    const hourlyMap = new Map<string, { failed: number; succeeded: number }>();
    for (const tx of filteredTxs) {
      const key =
        groupBy === 'gateway'
          ? tx.gateway || 'Unknown Gateway'
          : groupBy === 'paymentMethod'
          ? tx.paymentMethod || 'Unknown Method'
          : tx.failureReason || 'Unspecified Failure';
      const prev = reasonMap.get(key) || { count: 0, totalAmount: 0 };
      reasonMap.set(key, { count: prev.count + 1, totalAmount: prev.totalAmount + tx.amount });

      const d = new Date(tx.createdAt);
      const hr = `${String(d.getHours()).padStart(2, '0')}:00`;
      const hp = hourlyMap.get(hr) || { failed: 0, succeeded: 0 };
      if (tx.status === 'failed') hp.failed += 1;
      else if (tx.status === 'succeeded') hp.succeeded += 1;
      hourlyMap.set(hr, hp);
    }

    const totalFiltered = filteredTxs.length || 1;
    const grouped = Array.from(reasonMap.entries())
      .map(([key, v]) => ({
        key,
        count: v.count,
        totalAmount: v.totalAmount,
        percentage: Number(((v.count / totalFiltered) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.count - a.count);

    const failedOnly = filteredTxs.filter((t) => t.status === 'failed');
    const failedAmount = failedOnly.reduce((s, t) => s + t.amount, 0);
    const failureRatePct = windowTxs.length > 0 ? Number(((failedOnly.length / windowTxs.length) * 100).toFixed(1)) : 0;

    results.transactions = filteredTxs as unknown as Array<Record<string, unknown>>;
    results.groupedTransactions = grouped;
    results.statistics = {
      periodLabel: dateRange === 'today' ? 'Today' : dateRange === 'all' ? 'All records' : dateRange,
      failedCount: failedOnly.length,
      totalTransactionsInWindow: windowTxs.length,
      failedAmount,
      averageTicket: failedOnly.length > 0 ? Math.round(failedAmount / failedOnly.length) : 0,
      failureRatePct,
      hourlyTrend: Array.from(hourlyMap.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([time, v]) => ({ time, ...v })),
    };
    results.report = {
      reportId: createId('RPT'),
      generatedAt: nowIso,
      headline: statusFilter === 'failed'
        ? `Payment Failure Investigation (${dateRange === 'today' ? 'Today' : 'Filtered'})`
        : `Payment Breakdown by ${groupBy === 'paymentMethod' ? 'Payment Method' : 'Gateway'}`,
      highlights: [
        statusFilter === 'failed'
          ? `Identified ${failedOnly.length} failed payment(s) out of ${windowTxs.length} transactions totaling ₹${failedAmount.toLocaleString('en-IN')}.`
          : `Analyzed ${filteredTxs.length} transactions (${failedOnly.length} failed, ${failureRatePct}% failure rate).`,
        ...(grouped[0] ? [`Top ${groupBy === 'gateway' ? 'gateway' : groupBy === 'paymentMethod' ? 'method' : 'failure driver'}: ${grouped[0].key} (${grouped[0].count} transactions, ${grouped[0].percentage}%).`] : []),
      ],
      metrics: results.statistics,
    };
    summary =
      statusFilter === 'failed'
        ? `Reviewed ${failedOnly.length} failed payment(s) out of ${windowTxs.length} transactions totaling ₹${failedAmount.toLocaleString('en-IN')}.`
        : `Analyzed ${filteredTxs.length} transactions across ${grouped.length} ${groupBy === 'paymentMethod' ? 'payment methods' : 'gateways'}.`;
    verifyDetail = `Verified ${filteredTxs.length} transaction(s) and summary metrics.`;
  } else if (plan.intent === 'compare_products') {
    const limit = Number(filters.limit || 3);
    const ranked = [...store.products]
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, limit)
      .map((p) => ({
        ...p,
        grossMarginPct: p.totalRevenue > 0 ? Number((((p.totalRevenue - p.costPrice * p.totalSold) / p.totalRevenue) * 100).toFixed(1)) : 0,
      }));
    results.products = ranked as unknown as Array<Record<string, unknown>>;
    results.statistics = {
      totalComparedRevenue: ranked.reduce((s, p) => s + p.totalRevenue, 0),
      totalComparedUnits: ranked.reduce((s, p) => s + p.totalSold, 0),
    };
    summary = `Compared top ${ranked.length} revenue-generating products led by ${ranked[0]?.name}.`;
    verifyDetail = `Verified top ${ranked.length} product revenue ranking.`;
  } else if (plan.intent === 'find_delayed_orders') {
    const delayed = store.orders.filter((o) => o.status === 'delayed').sort((a, b) => b.delayDays - a.delayDays);
    const avgDelayDays = delayed.length > 0 ? Number((delayed.reduce((s, o) => s + o.delayDays, 0) / delayed.length).toFixed(1)) : 0;
    results.orders = delayed as unknown as Array<Record<string, unknown>>;
    results.statistics = {
      delayedOrderCount: delayed.length,
      avgDelayDays,
      atRiskRevenue: delayed.reduce((s, o) => s + o.totalAmount, 0),
    };
    summary = `Located ${delayed.length} delayed order(s) with an average delay of ${avgDelayDays} days.`;
    verifyDetail = `Verified ${delayed.length} delayed order(s).`;
  } else if (plan.intent === 'sales_report') {
    const targetMonth = Number(filters.month || new Date().getMonth() + 1) - 1;
    const monthTxs = store.transactions.filter((tx) => new Date(tx.createdAt).getMonth() === targetMonth);
    const succeeded = monthTxs.filter((t) => t.status === 'succeeded');
    const failed = monthTxs.filter((t) => t.status === 'failed');
    const dailyMap = new Map<string, { revenue: number; orders: number; failedAmount: number }>();
    for (const tx of monthTxs) {
      const label = new Date(tx.createdAt).toLocaleDateString('en-IN', { month: 'short', day: '2-digit' });
      const prev = dailyMap.get(label) || { revenue: 0, orders: 0, failedAmount: 0 };
      if (tx.status === 'succeeded') {
        prev.revenue += tx.amount;
        prev.orders += 1;
      } else if (tx.status === 'failed') {
        prev.failedAmount += tx.amount;
      }
      dailyMap.set(label, prev);
    }
    const monthOrders = store.orders.filter((o) => new Date(o.orderedAt).getMonth() === targetMonth && o.status !== 'cancelled');
    const prodMap = new Map<string, { sku: string; name: string; category: string; revenue: number; units: number }>();
    monthOrders.forEach((o) =>
      o.items.forEach((it) => {
        const prev = prodMap.get(it.sku) || { sku: it.sku, name: it.name, category: it.category, revenue: 0, units: 0 };
        prev.revenue += it.lineTotal;
        prev.units += it.quantity;
        prodMap.set(it.sku, prev);
      })
    );
    const succeededAmount = succeeded.reduce((s, t) => s + t.amount, 0);
    const monthLabel = new Date(2026, targetMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
    results.salesSeries = Array.from(dailyMap.entries()).map(([label, v]) => ({ label, ...v }));
    results.products = Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
    results.statistics = {
      periodLabel: monthLabel,
      succeededAmount,
      succeededCount: succeeded.length,
      failedAmount: failed.reduce((s, t) => s + t.amount, 0),
      averageTicket: monthTxs.length > 0 ? Math.round(monthTxs.reduce((s, t) => s + t.amount, 0) / monthTxs.length) : 0,
    };
    summary = `All done. Sales report for ${monthLabel} is ready with ₹${succeededAmount.toLocaleString('en-IN')} in settled revenue.`;
    verifyDetail = `Verified sales aggregation across ${results.salesSeries.length} daily buckets.`;
  } else if (plan.intent === 'refund_order' && orderNumber) {
    const idx = store.orders.findIndex((o) => o.orderNumber === orderNumber);
    if (idx !== -1) {
      store.orders[idx] = {
        ...store.orders[idx],
        status: 'refunded',
        refundStatus: 'refunded',
        refundedAt: nowIso,
        refundedBy: user.email,
        refundReason: String(filters.refundReason || 'Approved customer refund via NEXUS Intent Studio'),
        isMutated: true,
      };
      store.transactions = store.transactions.map((t) =>
        t.orderNumber === orderNumber && t.status === 'succeeded' ? { ...t, status: 'refunded', isMutated: true } : t
      );
      saveStore(store);
      const readBack = store.orders.find((o) => o.orderNumber === orderNumber)!;
      results.orders = [readBack as unknown as Record<string, unknown>];
      results.refundReceipt = {
        receiptId: `REF-${orderNumber}-${Date.now().toString().slice(-4)}`,
        orderNumber,
        customerName: readBack.customerName,
        customerCompany: readBack.customerCompany,
        amount: readBack.totalAmount,
        currency: 'INR',
        refundStatus: readBack.refundStatus,
        refundedBy: readBack.refundedBy,
        refundedAt: readBack.refundedAt,
        reason: readBack.refundReason,
        verifiedRecord: readBack,
      };
      summary = `Refund completed and verified for Order #${orderNumber} (₹${readBack.totalAmount.toLocaleString('en-IN')}).`;
      verifyDetail = `Verified Order #${orderNumber} status is "Refunded" in workspace store.`;
    }
  } else if (plan.intent === 'update_order_status' && orderNumber) {
    const idx = store.orders.findIndex((o) => o.orderNumber === orderNumber);
    const newStatus = (filters.newStatus as LocalOrder['status']) || 'delivered';
    if (idx !== -1) {
      store.orders[idx] = {
        ...store.orders[idx],
        status: newStatus,
        ...(newStatus === 'delivered' ? { deliveredAt: nowIso, delayDays: 0 } : {}),
        isMutated: true,
      };
      saveStore(store);
      const readBack = store.orders.find((o) => o.orderNumber === orderNumber)!;
      results.orders = [readBack as unknown as Record<string, unknown>];
      results.updatedOrder = readBack as unknown as Record<string, unknown>;
      summary = `Updated Order #${orderNumber} status to "${newStatus}" and verified.`;
      verifyDetail = `Verified Order #${orderNumber} status is "${readBack.status}".`;
    }
  } else if (plan.intent === 'retry_payment' && transactionId) {
    const idx = store.transactions.findIndex((t) => t.transactionId.toUpperCase() === transactionId);
    if (idx !== -1) {
      store.transactions[idx] = {
        ...store.transactions[idx],
        status: 'succeeded',
        failureReason: null,
        failureCode: null,
        isMutated: true,
      };
      const ordIdx = store.orders.findIndex((o) => o.orderNumber === store.transactions[idx].orderNumber);
      if (ordIdx !== -1 && store.orders[ordIdx].status === 'delayed') {
        store.orders[ordIdx] = {
          ...store.orders[ordIdx],
          status: 'processing',
          isMutated: true,
        };
      }
      saveStore(store);
      const readBack = store.transactions.find((t) => t.transactionId.toUpperCase() === transactionId)!;
      results.transactions = [readBack as unknown as Record<string, unknown>];
      results.statistics = { retriedTransactionId: readBack.transactionId };
      summary = `Payment retry succeeded for ${readBack.transactionId} (₹${readBack.amount.toLocaleString('en-IN')}). Verified transaction status is now Succeeded.`;
      verifyDetail = `Verified transaction ${readBack.transactionId} status is "succeeded" in workspace store.`;
    }
  } else if (plan.intent === 'restock_product') {
    const restockQty = Number(filters.restockQuantity || 25);
    const targetSkus = new Set(matchedProducts.map((p) => p.sku));
    const updatedProducts: LocalProduct[] = [];
    store.products = store.products.map((prod) => {
      if (!targetSkus.has(prod.sku)) return prod;
      const nextStock = prod.stockQuantity + restockQty;
      const nextProd: LocalProduct = {
        ...prod,
        stockQuantity: nextStock,
        status: nextStock < 15 ? 'low_stock' : 'active',
        isMutated: true,
      };
      updatedProducts.push(nextProd);
      return nextProd;
    });
    saveStore(store);
    const readBack = store.products.filter((p) => targetSkus.has(p.sku));
    results.products = readBack as unknown as Array<Record<string, unknown>>;
    results.statistics = {
      restockedCount: readBack.length,
      restockUnitsPerItem: restockQty,
      restockedSku: readBack.length === 1 ? readBack[0].sku : undefined,
    };
    summary =
      readBack.length > 1
        ? `Restocked ${readBack.length} low-stock catalog item(s) (+${restockQty} units each) and verified inventory levels.`
        : `Restocked ${readBack[0]?.name} (${readBack[0]?.sku}). Verified current stock is ${readBack[0]?.stockQuantity} units.`;
    verifyDetail = `Verified inventory stock updated for ${readBack.length} product(s).`;
  } else if (plan.intent === 'query_products') {
    const lowStockOnly = Boolean(filters.lowStockOnly);
    const cat = filters.category ? String(filters.category) : undefined;
    const limit = Number(filters.limit || 25);
    const matched = store.products
      .filter((p) => {
        if (skuFilter && p.sku.toUpperCase() !== skuFilter) return false;
        if (lowStockOnly && p.status !== 'low_stock' && p.stockQuantity >= 15) return false;
        if (cat && p.category !== cat) return false;
        return true;
      })
      .sort((a, b) => (lowStockOnly ? a.stockQuantity - b.stockQuantity : b.totalRevenue - a.totalRevenue))
      .slice(0, limit);
    results.products = matched as unknown as Array<Record<string, unknown>>;
    results.statistics = {
      totalMatched: matched.length,
      lowStockCount: store.products.filter((p) => p.status === 'low_stock' || p.stockQuantity < 15).length,
    };
    summary = `Loaded ${matched.length} matching catalog item(s) with real-time stock and status details.`;
    verifyDetail = `Verified ${matched.length} product record(s).`;
  } else if (plan.intent === 'query_customers') {
    const seg = filters.segment ? String(filters.segment) : undefined;
    const city = filters.city ? String(filters.city).toLowerCase() : undefined;
    const limit = Number(filters.limit || 25);
    const matched = [...store.customers]
      .filter((c) => {
        if (seg && c.segment !== seg) return false;
        if (city && c.city.toLowerCase() !== city) return false;
        return true;
      })
      .sort((a, b) => b.lifetimeValue - a.lifetimeValue)
      .slice(0, limit);
    results.customers = matched as unknown as Array<Record<string, unknown>>;
    summary = `Loaded ${matched.length} matching customer account(s) ranked by lifetime value.`;
    verifyDetail = `Verified ${matched.length} customer accounts.`;
  } else if (plan.intent === 'query_orders') {
    const minAmount = filters.minAmount ? Number(filters.minAmount) : undefined;
    const statusFilter = filters.status ? String(filters.status) : undefined;
    const limit = Number(filters.limit || 25);
    const matched = orderNumber
      ? matchedOrders
      : [...store.orders]
          .filter((o) => {
            if (minAmount !== undefined && o.totalAmount < minAmount) return false;
            if (statusFilter && o.status !== statusFilter) return false;
            return true;
          })
          .sort((a, b) => String(b.orderedAt).localeCompare(String(a.orderedAt)))
          .slice(0, limit);
    results.orders = matched as unknown as Array<Record<string, unknown>>;
    summary = `Loaded ${matched.length} matching order record(s).`;
    verifyDetail = `Verified ${matched.length} order record(s).`;
  }

  stages[4] = {
    key: 'execute',
    label: 'Executing approved actions',
    status: 'completed',
    detail: `Executed ${steps.length} operation(s) successfully.`,
    timestamp: nowIso,
  };
  stages[5] = {
    key: 'verify',
    label: 'Verifying results',
    status: 'completed',
    detail: verifyDetail,
    timestamp: nowIso,
  };

  const completedWf: WorkflowExecution = {
    workflowId,
    userId: user.userId,
    userEmail: user.email,
    userRole: user.role,
    instruction,
    workflowName: plan.workflowName,
    intentType: plan.intent,
    mode: 'demo_fallback',
    status: 'completed',
    assistantMessage: summary,
    dynamicView: plan.dynamicView,
    plan: { intent: plan.intent, workflowName: plan.workflowName, entity: plan.entity, filters, steps, requiresConfirmation: requiresConfirm },
    stages,
    results,
    summary,
    actionCount: steps.length,
    executionTimeMs: 36,
    conversationContext,
    createdAt: nowIso,
    completedAt: nowIso,
  };

  const existingIdx = store.workflows.findIndex((w) => w.workflowId === workflowId);
  if (existingIdx !== -1) {
    store.workflows[existingIdx] = completedWf;
  } else {
    store.workflows.unshift(completedWf);
  }

  store.auditLogs.unshift({
    auditId: createId('AUD'),
    workflowId,
    userId: user.userId,
    userEmail: user.email,
    userRole: user.role,
    instruction,
    intent: plan.intent,
    actionIds: steps.map((s) => s.actionId),
    decision: confirmed ? 'CONFIRMED' : 'ALLOWED',
    reason: confirmed
      ? `Operator (${user.role}) explicitly confirmed and verified ${plan.workflowName}.`
      : `Authorized execution completed for ${user.role}.`,
    targetResource: formatTargetResourceLocal(filters, plan.entity),
    verificationStatus: 'VERIFIED',
    timestamp: nowIso,
  });

  saveStore(store);
  return completedWf;
}

export function handleFallbackRequest<T>(path: string, options: RequestInit = {}): T {
  const store = loadStore();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const [cleanPath, queryStr = ''] = path.split('?');
  const params = new URLSearchParams(queryStr);

  if (cleanPath === '/health') {
    return {
      status: 'offline_demo',
      service: 'local-fallback-engine',
      database: { status: 'local_fallback', mode: 'local_fallback', seeded: true },
      ai: { geminiConfigured: false, model: 'deterministic-fallback', mode: 'demo_fallback' },
      timestamp: new Date().toISOString(),
    } as T;
  }

  if (cleanPath === '/auth/demo-session' && method === 'POST') {
    const role = (body.role as UserRole) || 'ANALYST';
    const user = setActiveFallbackRole(role);
    return { token: `local-demo-${role}`, user } as T;
  }

  if (cleanPath === '/auth/login' && method === 'POST') {
    const found = store.users.find((u) => u.email.toLowerCase() === String(body.email || '').toLowerCase());
    if (!found || body.password !== 'NexusDemo!2026') {
      throw new Error('Invalid credentials.');
    }
    const user = setActiveFallbackRole(found.role);
    return { token: `local-demo-${found.role}`, user } as T;
  }

  if (cleanPath === '/auth/me') {
    return { user: getActiveFallbackUser() } as T;
  }

  if (cleanPath === '/workspace/overview') {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const todayTxs = store.transactions.filter((t) => new Date(t.createdAt).getTime() >= startOfToday);
    const todayFailed = todayTxs.filter((t) => t.status === 'failed');
    const grossSettledRevenue = store.transactions.filter((t) => t.status === 'succeeded').reduce((s, t) => s + t.amount, 0);

    const overview: WorkspaceOverviewData = {
      statistics: {
        todayFailedCount: todayFailed.length,
        todayFailedAmount: todayFailed.reduce((s, t) => s + t.amount, 0),
        todayTotalTransactions: todayTxs.length,
        grossSettledRevenue,
        delayedOrderCount: store.orders.filter((o) => o.status === 'delayed').length,
        totalOrders: store.orders.length,
        totalProducts: store.products.length,
        totalCustomers: store.customers.length,
      },
      recentWorkflows: store.workflows.slice(0, 5).map((w) => ({
        workflowId: w.workflowId,
        workflowName: w.workflowName,
        instruction: w.instruction,
        status: w.status,
        dynamicView: w.dynamicView,
        actionCount: w.actionCount,
        userRole: w.userRole,
        mode: w.mode,
        createdAt: w.createdAt,
      })),
      recentActivity: store.transactions.slice(0, 6).map((t) => ({
        transactionId: t.transactionId,
        orderNumber: t.orderNumber,
        customerName: t.customerName,
        amount: t.amount,
        status: t.status,
        failureReason: t.failureReason,
        paymentMethod: t.paymentMethod,
        createdAt: t.createdAt,
      })),
      aiEngine: {
        geminiConfigured: false,
        modeLabel: 'Offline Demo Engine',
        model: 'deterministic-fallback',
      },
    };
    return overview as T;
  }

  if (cleanPath === '/intent/run' && method === 'POST') {
    const user = getActiveFallbackUser();
    const instruction = String(body.instruction || '');
    const history = (body.conversationHistory as Array<{ role: 'user' | 'assistant'; content: string }>) || [];
    const prevPlan = (body.previousPlan as Record<string, unknown>) || null;
    const plan = interpretLocal(instruction, history, prevPlan);
    const updatedHistory = [
      ...history,
      { role: 'user' as const, content: instruction },
      { role: 'assistant' as const, content: plan.assistantMessage },
    ];
    const workflow = executeLocalPlan(store, user, instruction, plan, updatedHistory, false);
    return { workflow, interpretedPlan: plan, mode: 'demo_fallback', fallbackReason: 'Offline demo mode active.' } as T;
  }

  if (cleanPath === '/intent/confirm' && method === 'POST') {
    const user = getActiveFallbackUser();
    const wf = store.workflows.find((w) => w.workflowId === body.workflowId);
    if (!wf) throw new Error('Workflow not found.');
    const plan = {
      status: 'ready' as const,
      intent: wf.intentType,
      workflowName: wf.workflowName,
      entity: (wf.plan.entity as 'orders') || 'orders',
      dynamicView: wf.dynamicView,
      assistantMessage: wf.assistantMessage,
      filters: { ...(wf.plan.filters || {}), ...(body.refundReason ? { refundReason: body.refundReason } : {}) },
      actions: (wf.plan.steps || []).map((s) => s.actionId),
    };
    const updated = executeLocalPlan(store, user, wf.instruction, plan, wf.conversationContext || [], true, wf.workflowId);
    return { workflow: updated } as T;
  }

  if (cleanPath === '/intent/cancel' && method === 'POST') {
    const user = getActiveFallbackUser();
    const idx = store.workflows.findIndex((w) => w.workflowId === body.workflowId);
    if (idx !== -1) {
      store.workflows[idx].status = 'cancelled';
      store.workflows[idx].assistantMessage = 'Operation cancelled by operator before execution.';
      store.workflows[idx].summary = store.workflows[idx].assistantMessage;
      store.workflows[idx].completedAt = new Date().toISOString();
      store.auditLogs.unshift({
        auditId: createId('AUD'),
        workflowId: store.workflows[idx].workflowId,
        userId: user.userId,
        userEmail: user.email,
        userRole: user.role,
        instruction: store.workflows[idx].instruction,
        intent: store.workflows[idx].intentType,
        actionIds: [],
        decision: 'CANCELLED',
        reason: store.workflows[idx].assistantMessage,
        targetResource: store.workflows[idx].workflowName,
        verificationStatus: 'NOT_APPLICABLE',
        timestamp: new Date().toISOString(),
      });
      saveStore(store);
      return { workflow: store.workflows[idx] } as T;
    }
    throw new Error('Workflow not found.');
  }

  if (cleanPath === '/workflows') {
    const status = params.get('status') || 'all';
    const search = (params.get('search') || '').toLowerCase();
    const items = store.workflows.filter((w) => {
      if (status !== 'all' && w.status !== status) return false;
      if (search && !w.instruction.toLowerCase().includes(search) && !w.workflowName.toLowerCase().includes(search) && !w.workflowId.toLowerCase().includes(search)) return false;
      return true;
    });
    return { items } as T;
  }

  if (cleanPath.startsWith('/workflows/')) {
    const id = decodeURIComponent(cleanPath.replace('/workflows/', ''));
    const wf = store.workflows.find((w) => w.workflowId === id);
    if (!wf) throw new Error('Workflow not found.');
    return { workflow: wf } as T;
  }

  if (cleanPath === '/audit') {
    const decision = params.get('decision') || 'all';
    const role = params.get('role') || 'all';
    const search = (params.get('search') || '').toLowerCase();
    const items = store.auditLogs.filter((a) => {
      if (decision !== 'all' && a.decision !== decision) return false;
      if (role !== 'all' && a.userRole !== role) return false;
      if (search && !a.instruction.toLowerCase().includes(search) && !a.reason.toLowerCase().includes(search) && !a.workflowId.toLowerCase().includes(search)) return false;
      return true;
    });
    return { items } as T;
  }

  if (cleanPath === '/permissions') {
    const user = getActiveFallbackUser();
    return {
      currentRole: user.role,
      roles: ROLE_CAPABILITIES,
      users: store.users,
    } as T;
  }

  if (cleanPath.startsWith('/permissions/users/') && method === 'PATCH') {
    const userId = decodeURIComponent(cleanPath.replace('/permissions/users/', '').replace('/role', ''));
    const target = store.users.find((u) => u.userId === userId);
    if (target && body.role) {
      target.role = body.role;
      saveStore(store);
    }
    return { user: target } as T;
  }

  const requireOfflineWrite = (
    requiredPerm: string,
    actionLabel: string,
    instruction: string,
    intent: string,
    targetResource: string
  ): LocalUser => {
    const active = getActiveFallbackUser();
    if (!ROLE_CAPABILITIES[active.role].permissions.includes(requiredPerm)) {
      const msg = `Your current role (${active.role}) does not have permission to ${actionLabel}.`;
      store.auditLogs.unshift({
        auditId: createId('AUD'),
        workflowId: 'DIRECT-ACTION-BLOCKED',
        userId: active.userId,
        userEmail: active.email,
        userRole: active.role,
        instruction,
        intent,
        actionIds: [requiredPerm],
        decision: 'REJECTED',
        reason: msg,
        targetResource,
        verificationStatus: 'NOT_APPLICABLE',
        timestamp: new Date().toISOString(),
      });
      saveStore(store);
      throw { status: 403, message: msg };
    }
    return active;
  };

  if (cleanPath === '/data/orders' && method === 'POST') {
    const active = requireOfflineWrite('write:order_status', 'create new orders', 'Create new order', 'create_order', 'orders');
    const customer = store.customers.find((c) => c.customerId === body.customerId);
    const product = store.products.find((p) => p.sku === body.sku);
    if (!customer || !product) {
      throw { status: 404, message: 'Customer or product not found.' };
    }
    const quantity = Math.max(1, Math.min(100, Number(body.quantity || 1)));
    const nextOrderNumber = store.orders.reduce((max, o) => Math.max(max, o.orderNumber), 1200) + 1;
    const lineTotal = product.unitPrice * quantity;
    const nowIso = new Date().toISOString();
    const expectedIso = new Date(Date.now() + 4 * 86400000).toISOString();

    const newOrder: LocalOrder = {
      orderNumber: nextOrderNumber,
      customerId: customer.customerId,
      customerName: customer.name,
      customerEmail: customer.email,
      customerCompany: customer.company,
      items: [
        {
          productId: product.sku,
          sku: product.sku,
          name: product.name,
          category: product.category,
          quantity,
          unitPrice: product.unitPrice,
          lineTotal,
        },
      ],
      totalAmount: lineTotal,
      status: 'processing',
      orderedAt: nowIso,
      expectedDeliveryAt: expectedIso,
      deliveredAt: null,
      delayDays: 0,
      delayReason: null,
      refundStatus: 'none',
      refundedAt: null,
      refundedBy: null,
      refundReason: null,
      isMutated: true,
      isCreated: true,
    };

    const newTx: LocalTransaction = {
      transactionId: `TXN-${90001 + store.transactions.length}`,
      orderNumber: nextOrderNumber,
      customerId: customer.customerId,
      customerName: customer.name,
      amount: lineTotal,
      currency: 'INR',
      paymentMethod: String(body.paymentMethod || 'UPI'),
      gateway: 'Razorpay',
      status: 'succeeded',
      failureReason: null,
      failureCode: null,
      createdAt: nowIso,
      isMutated: true,
      isCreated: true,
    };

    customer.totalOrders += 1;
    customer.lifetimeValue += lineTotal;
    customer.isMutated = true;

    product.totalSold += quantity;
    product.totalRevenue += lineTotal;
    product.stockQuantity = Math.max(0, product.stockQuantity - quantity);
    product.status = product.stockQuantity < 18 ? 'low_stock' : 'active';
    product.isMutated = true;

    store.orders.unshift(newOrder);
    store.transactions.unshift(newTx);
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId: 'DIRECT-ORDER-CREATE',
      userId: active.userId,
      userEmail: active.email,
      userRole: active.role,
      instruction: `Created Order #${nextOrderNumber} for ${customer.name} (${quantity}x ${product.name})`,
      intent: 'create_order',
      actionIds: ['write:order_status'],
      decision: 'CONFIRMED',
      reason: `Order #${nextOrderNumber} and transaction ${newTx.transactionId} created and verified.`,
      targetResource: `Order #${nextOrderNumber}`,
      verificationStatus: 'VERIFIED',
      timestamp: nowIso,
    });
    saveStore(store);
    const verifiedOrder = store.orders.find((o) => o.orderNumber === nextOrderNumber)!;
    return { order: verifiedOrder, transaction: newTx } as T;
  }

  const statusMatch = cleanPath.match(/^\/data\/orders\/(\d+)\/status$/);
  if (statusMatch && method === 'PATCH') {
    const orderNumber = Number(statusMatch[1]);
    const active = requireOfflineWrite('write:order_status', 'update order status', `Update Order #${orderNumber}`, 'update_order_status', `Order #${orderNumber}`);
    const idx = store.orders.findIndex((o) => o.orderNumber === orderNumber);
    if (idx === -1) throw { status: 404, message: `Order #${orderNumber} not found.` };
    const nextStatus = (body.status as LocalOrder['status']) || 'delivered';
    const prevStatus = store.orders[idx].status;
    const nowIso = new Date().toISOString();
    store.orders[idx] = {
      ...store.orders[idx],
      status: nextStatus,
      ...(nextStatus === 'delivered' ? { deliveredAt: nowIso, delayDays: 0, delayReason: null } : {}),
      isMutated: true,
    };
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId: 'DIRECT-ORDER-STATUS',
      userId: active.userId,
      userEmail: active.email,
      userRole: active.role,
      instruction: `Updated Order #${orderNumber} status: ${prevStatus} -> ${nextStatus}`,
      intent: 'update_order_status',
      actionIds: ['update_order_status'],
      decision: 'CONFIRMED',
      reason: `Order #${orderNumber} updated from "${prevStatus}" to "${nextStatus}" and verified.`,
      targetResource: `Order #${orderNumber}`,
      verificationStatus: 'VERIFIED',
      timestamp: nowIso,
    });
    saveStore(store);
    const verifiedOrder = store.orders.find((o) => o.orderNumber === orderNumber)!;
    return { order: verifiedOrder } as T;
  }

  const refundMatch = cleanPath.match(/^\/data\/orders\/(\d+)\/refund$/);
  if (refundMatch && method === 'POST') {
    const orderNumber = Number(refundMatch[1]);
    const active = requireOfflineWrite('write:refund', 'issue refunds', `Refund Order #${orderNumber}`, 'refund_order', `Order #${orderNumber}`);
    const idx = store.orders.findIndex((o) => o.orderNumber === orderNumber);
    if (idx === -1) throw { status: 404, message: `Order #${orderNumber} not found.` };
    const nowIso = new Date().toISOString();
    store.orders[idx] = {
      ...store.orders[idx],
      status: 'refunded',
      refundStatus: 'refunded',
      refundedAt: nowIso,
      refundedBy: active.email,
      refundReason: String(body.reason || 'Refund processed from Data Explorer'),
      isMutated: true,
    };
    store.transactions = store.transactions.map((t) =>
      t.orderNumber === orderNumber && t.status === 'succeeded' ? { ...t, status: 'refunded', isMutated: true } : t
    );
    const receiptId = `REF-${orderNumber}-${Date.now().toString().slice(-4)}`;
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId: 'DIRECT-ORDER-REFUND',
      userId: active.userId,
      userEmail: active.email,
      userRole: active.role,
      instruction: `Refunded Order #${orderNumber} (₹${store.orders[idx].totalAmount.toLocaleString('en-IN')})`,
      intent: 'refund_order',
      actionIds: ['execute_refund'],
      decision: 'CONFIRMED',
      reason: `Order #${orderNumber} refunded and verified in Data Explorer.`,
      targetResource: `Order #${orderNumber}`,
      verificationStatus: 'VERIFIED',
      timestamp: nowIso,
    });
    saveStore(store);
    const verifiedOrder = store.orders.find((o) => o.orderNumber === orderNumber)!;
    return { order: verifiedOrder, receiptId } as T;
  }

  const retryMatch = cleanPath.match(/^\/data\/transactions\/([^/]+)\/retry$/);
  if (retryMatch && method === 'POST') {
    const transactionId = decodeURIComponent(retryMatch[1]);
    const active = requireOfflineWrite('write:order_status', 'retry failed payments', `Retry ${transactionId}`, 'retry_payment', transactionId);
    const idx = store.transactions.findIndex((t) => t.transactionId.toUpperCase() === transactionId.toUpperCase());
    if (idx === -1) throw { status: 404, message: `Transaction ${transactionId} not found.` };
    const nowIso = new Date().toISOString();
    store.transactions[idx] = {
      ...store.transactions[idx],
      status: 'succeeded',
      failureReason: null,
      failureCode: null,
      isMutated: true,
    };
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId: 'DIRECT-TX-RETRY',
      userId: active.userId,
      userEmail: active.email,
      userRole: active.role,
      instruction: `Retried failed transaction ${transactionId}`,
      intent: 'retry_payment',
      actionIds: ['retry_payment'],
      decision: 'CONFIRMED',
      reason: `Transaction ${transactionId} recovered to succeeded and verified.`,
      targetResource: transactionId,
      verificationStatus: 'VERIFIED',
      timestamp: nowIso,
    });
    saveStore(store);
    const verifiedTx = store.transactions.find((t) => t.transactionId.toUpperCase() === transactionId.toUpperCase())!;
    return { transaction: verifiedTx } as T;
  }

  const restockMatch = cleanPath.match(/^\/data\/products\/([^/]+)\/restock$/);
  if (restockMatch && method === 'PATCH') {
    const sku = decodeURIComponent(restockMatch[1]);
    const active = requireOfflineWrite('write:order_status', 'restock inventory', `Restock ${sku}`, 'restock_product', sku);
    const idx = store.products.findIndex((p) => p.sku.toUpperCase() === sku.toUpperCase());
    if (idx === -1) throw { status: 404, message: `Product ${sku} not found.` };
    const quantity = Math.max(1, Math.min(500, Number(body.quantity || 25)));
    const nextStock = store.products[idx].stockQuantity + quantity;
    const nowIso = new Date().toISOString();
    store.products[idx] = {
      ...store.products[idx],
      stockQuantity: nextStock,
      status: nextStock < 18 ? 'low_stock' : 'active',
      isMutated: true,
    };
    store.auditLogs.unshift({
      auditId: createId('AUD'),
      workflowId: 'DIRECT-RESTOCK',
      userId: active.userId,
      userEmail: active.email,
      userRole: active.role,
      instruction: `Restocked ${sku} (+${quantity} units)`,
      intent: 'restock_product',
      actionIds: ['restock_product'],
      decision: 'CONFIRMED',
      reason: `${store.products[idx].name} (${sku}) restocked by ${quantity} units (now ${nextStock}) and verified.`,
      targetResource: sku,
      verificationStatus: 'VERIFIED',
      timestamp: nowIso,
    });
    saveStore(store);
    const verifiedProduct = store.products.find((p) => p.sku.toUpperCase() === sku.toUpperCase())!;
    return { product: verifiedProduct } as T;
  }

  if (cleanPath.startsWith('/data/') && method === 'GET') {
    const entity = cleanPath.replace('/data/', '');
    const page = Math.max(1, Number(params.get('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(params.get('limit') || 15)));
    const search = (params.get('search') || '').toLowerCase();
    const sortBy = params.get('sortBy') || '';
    const sortDir = params.get('sortDir') === 'asc' ? 1 : -1;

    let rows: Array<Record<string, unknown>> = [];
    if (entity === 'transactions') {
      const status = params.get('status') || 'all';
      rows = store.transactions.filter((t) => {
        if (status !== 'all' && t.status !== status) return false;
        if (search && !t.transactionId.toLowerCase().includes(search) && !t.customerName.toLowerCase().includes(search) && !String(t.orderNumber).includes(search.replace('#', ''))) return false;
        return true;
      }) as unknown as Array<Record<string, unknown>>;
    } else if (entity === 'orders') {
      const status = params.get('status') || 'all';
      rows = store.orders.filter((o) => {
        if (status !== 'all' && o.status !== status) return false;
        if (search && !o.customerName.toLowerCase().includes(search) && !o.customerCompany.toLowerCase().includes(search) && !String(o.orderNumber).includes(search.replace('#', ''))) return false;
        return true;
      }) as unknown as Array<Record<string, unknown>>;
    } else if (entity === 'products') {
      const category = params.get('category') || 'all';
      rows = store.products.filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        if (search && !p.name.toLowerCase().includes(search) && !p.sku.toLowerCase().includes(search)) return false;
        return true;
      }) as unknown as Array<Record<string, unknown>>;
    } else if (entity === 'customers') {
      const segment = params.get('segment') || 'all';
      rows = store.customers.filter((c) => {
        if (segment !== 'all' && c.segment !== segment) return false;
        if (search && !c.name.toLowerCase().includes(search) && !c.company.toLowerCase().includes(search) && !c.city.toLowerCase().includes(search)) return false;
        return true;
      }) as unknown as Array<Record<string, unknown>>;
    }

    if (sortBy) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
        return String(av || '').localeCompare(String(bv || '')) * sortDir;
      });
    } else if (entity === 'orders') {
      rows = [...rows].sort((a, b) => String(b.orderedAt).localeCompare(String(a.orderedAt)));
    } else if (entity === 'products') {
      rows = [...rows].sort((a, b) => Number(b.totalRevenue) - Number(a.totalRevenue));
    } else if (entity === 'customers') {
      rows = [...rows].sort((a, b) => Number(b.lifetimeValue) - Number(a.lifetimeValue));
    }

    const total = rows.length;
    const start = (page - 1) * limit;
    return {
      items: rows.slice(start, start + limit),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    } as T;
  }

  if (cleanPath === '/workspace/reset-demo' && method === 'POST') {
    localStorage.removeItem(DELTA_KEY);
    memoryStore = null;
    const fresh = createInitialStore();
    saveStore(fresh);
    return { message: 'Synthetic demo workspace reset cleanly.' } as T;
  }

  throw new Error(`Unsupported offline path: ${cleanPath}`);
}

export function hasLocalWorkflow(workflowId: string): boolean {
  const store = loadStore();
  return store.workflows.some((w) => w.workflowId === workflowId);
}

export function mergeWorkflowsWithLocal(apiItems: WorkflowExecution[]): WorkflowExecution[] {
  const store = loadStore();
  const seen = new Set(apiItems.map((w) => w.workflowId));
  const localOnly = store.workflows.filter((w) => !seen.has(w.workflowId) && w.workflowId !== 'WF-SAMPLE-101');
  return [...localOnly, ...apiItems].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function mergeAuditLogsWithLocal(apiItems: AuditLogEntry[]): AuditLogEntry[] {
  const store = loadStore();
  const seen = new Set(apiItems.map((a) => a.auditId));
  const localOnly = store.auditLogs.filter((a) => !seen.has(a.auditId) && a.auditId !== 'AUD-SAMPLE-001');
  return [...localOnly, ...apiItems].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export function __resetMemoryForTestOnly() {
  memoryStore = null;
}
