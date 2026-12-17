import assert from 'node:assert/strict';
import test from 'node:test';
import { DomainError, DomainService } from '../apps/api/src/domainService';
import { createIsolatedTestStore } from '../apps/api/src/store';
import { calculateBillTotals } from '../packages/shared/src/money';
import { BillingCycle, OrderStatus, PaymentMethod, PaymentStatus, StaffRole } from '../packages/shared/src/types';

function setupTwoTenants() {
  const storeManager = createIsolatedTestStore();
  storeManager.resetForTesting();
  const svc = new DomainService(storeManager);

  // Register & verify Owner A
  const regA = svc.register({
    name: 'Owner Alpha',
    email: 'alpha@rest-a.in',
    mobile: '+91 90000 00001',
    password: 'Password@123',
  });
  if (regA.devVerificationToken) {
    svc.verifyEmail(regA.devVerificationToken);
  }
  const ctxA0 = svc.authenticateToken(regA.sessionToken);
  const onboardA = svc.onboardRestaurant(ctxA0, {
    name: 'Alpha Kitchen',
    businessEmail: 'hello@rest-a.in',
    contactNumber: '+91 90000 00001',
    address: '10 MG Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    country: 'India',
    gstin: '27AAAAA0000A1Z5',
    planCode: 'STARTER',
    billingCycle: BillingCycle.MONTHLY,
  });

  // Register & verify Owner B
  const regB = svc.register({
    name: 'Owner Beta',
    email: 'beta@rest-b.in',
    mobile: '+91 90000 00002',
    password: 'Password@123',
  });
  if (regB.devVerificationToken) {
    svc.verifyEmail(regB.devVerificationToken);
  }
  const ctxB0 = svc.authenticateToken(regB.sessionToken);
  const onboardB = svc.onboardRestaurant(ctxB0, {
    name: 'Beta Bistro',
    businessEmail: 'hello@rest-b.in',
    contactNumber: '+91 90000 00002',
    address: '20 Park Street',
    city: 'Kolkata',
    state: 'West Bengal',
    postalCode: '700016',
    country: 'India',
    gstin: '19BBBBB0000B1Z5',
    planCode: 'STARTER',
    billingCycle: BillingCycle.MONTHLY,
  });

  const ctxA = svc.authenticateToken(regA.sessionToken);
  const ctxB = svc.authenticateToken(regB.sessionToken);

  return { svc, storeManager, ctxA, ctxB, restA: onboardA.restaurant, restB: onboardB.restaurant };
}

test('Cross-tenant isolation: Restaurant A cannot access or mutate Restaurant B resources', async () => {
  const { svc, ctxA, ctxB, restA, restB } = setupTwoTenants();

  // Add menu items & tables to each restaurant
  const catA = svc.createCategory(ctxA, { name: 'Alpha Mains', displayOrder: 1 });
  const itemA = svc.createMenuItem(ctxA, { categoryId: catA.id, name: 'Alpha Paneer', priceInr: '320.00' });
  const areaA = svc.createDiningArea(ctxA, { name: 'Alpha Hall' });
  const tblA = svc.createTable(ctxA, { diningAreaId: areaA.id, tableNumber: 'A1', name: 'Table A1', capacity: 4 });

  const catB = svc.createCategory(ctxB, { name: 'Beta Secret Curry', displayOrder: 1 });
  const itemB = svc.createMenuItem(ctxB, { categoryId: catB.id, name: 'Beta Secret Dish', priceInr: '450.00' });
  const areaB = svc.createDiningArea(ctxB, { name: 'Beta Hall' });
  const tblB = svc.createTable(ctxB, { diningAreaId: areaB.id, tableNumber: 'B1', name: 'Table B1', capacity: 4 });

  // Place order on Restaurant B via QR
  const orderB = svc.createPublicQrOrder(restB.slug, tblB.qrToken.token, {
    idempotencyKey: 'qr-b-unique-1',
    items: [{ menuItemId: itemB.id, quantity: 2 }],
  });
  const billB = svc.generateBill(ctxB, { orderId: orderB.order.id });

  // Verify Restaurant A lists ONLY Restaurant A items/orders
  const menuA = svc.listMenu(ctxA);
  assert.equal(menuA.items.length, 1);
  assert.equal(menuA.items[0].id, itemA.id);
  assert.equal(menuA.items.some((i) => i.id === itemB.id), false);

  const ordersA = svc.listOrders(ctxA);
  assert.equal(ordersA.some((o) => o.id === orderB.order.id), false);

  // Attempt cross-tenant mutations as Restaurant A -> all MUST throw 403/404
  assert.throws(() => svc.updateMenuItem(ctxA, itemB.id, { name: 'Hacked' }), DomainError);
  assert.throws(() => svc.deleteCategory(ctxA, catB.id), DomainError);
  assert.throws(() => svc.regenerateTableQr(ctxA, tblB.table.id), DomainError);
  assert.throws(() => svc.updateOrderStatus(ctxA, orderB.order.id, { status: OrderStatus.CANCELLED }), DomainError);
  assert.throws(() => svc.generateBill(ctxA, { orderId: orderB.order.id }), DomainError);
  assert.throws(
    () => svc.recordPayment(ctxA, { billId: billB.id, method: PaymentMethod.CASH, amountInr: '100.00' }),
    DomainError
  );
  assert.throws(() => svc.switchWorkspace(ctxA, restB.id), DomainError);

  // Backup cross-tenant download & restore MUST be denied
  const backupB = await svc.createBackup(ctxB);
  await assert.rejects(() => svc.downloadBackup(ctxA, backupB.id), DomainError);
  const bZip = (await svc.downloadBackup(ctxB, backupB.id)).buffer.toString('base64');
  await assert.rejects(() => svc.executeRestore(ctxA, bZip), (err: Error & { statusCode?: number }) => err.statusCode === 403);
  assert.ok(restA.id !== restB.id);
});

test('Role-based authorization prevents Waiter from billing/settings/backups', () => {
  const { svc, ctxA } = setupTwoTenants();
  svc.createStaff(ctxA, {
    name: 'Waiter Sam',
    email: 'waiter.sam@rest-a.in',
    mobile: '+91 91111 22222',
    password: 'Password@123',
    role: StaffRole.WAITER,
  });
  const waiterLogin = svc.login({ email: 'waiter.sam@rest-a.in', password: 'Password@123' });
  const waiterCtx = svc.authenticateToken(waiterLogin.sessionToken);

  assert.throws(() => svc.updateSettings(waiterCtx, { cgstPercent: '5.00' }), (e: DomainError) => e.statusCode === 403);
  assert.throws(() => svc.listStaff(waiterCtx), (e: DomainError) => e.statusCode === 403);
  assert.throws(() => svc.listBackups(waiterCtx), (e: DomainError) => e.statusCode === 403);
});

test('Trial eligibility prevents duplicate free trial after account deletion', () => {
  const storeManager = createIsolatedTestStore();
  storeManager.resetForTesting();
  const svc = new DomainService(storeManager);

  const adminLogin = svc.claimOrLoginSuperAdmin('super@rasoios.in', 'SuperSecret@123');
  const adminCtx = svc.authenticateToken(adminLogin.sessionToken);

  const reg = svc.register({
    name: 'Repeat Founder',
    email: 'REPEAT@Example.com ',
    mobile: '+91 98888 77777',
    password: 'Password@123',
  });
  if (reg.devVerificationToken) {
    svc.verifyEmail(reg.devVerificationToken);
  }
  const ctx = svc.authenticateToken(reg.sessionToken);

  const first = svc.onboardRestaurant(ctx, {
    name: 'First Cafe',
    businessEmail: 'first@example.com',
    contactNumber: '+91 98888 77777',
    address: '1 Street',
    city: 'Delhi',
    state: 'Delhi',
    postalCode: '110001',
    planCode: 'STARTER',
  });
  assert.equal(first.trialGranted, true);

  // Controlled deletion of first workspace
  svc.adminControlledDeleteRestaurant(adminCtx, first.restaurant.id, first.restaurant.slug);

  // Same verified email attempts second workspace onboarding -> trial MUST NOT be granted again
  const second = svc.onboardRestaurant(ctx, {
    name: 'Second Cafe',
    businessEmail: 'second@example.com',
    contactNumber: '+91 98888 77777',
    address: '2 Street',
    city: 'Delhi',
    state: 'Delhi',
    postalCode: '110001',
    planCode: 'STARTER',
  });
  assert.equal(second.trialGranted, false);
});

test('Decimal GST calculations, idempotent orders, and manual UPI payment verification', () => {
  const { svc, ctxA, restA } = setupTwoTenants();

  // Exact decimal math check
  const calc = calculateBillTotals(
    [{ categoryId: 'c1', unitPriceInr: '333.33', quantity: 3 }],
    { gstEnabled: true, cgstPercent: '2.50', sgstPercent: '2.50', serviceChargePercent: '5.00' },
    null
  );
  assert.equal(calc.subtotalInr, '999.99');
  assert.equal(calc.serviceChargeInr, '50.00');
  assert.equal(calc.cgstInr, '26.25');
  assert.equal(calc.sgstInr, '26.25');
  assert.equal(calc.totalPayableInr, '1102.49');

  const cat = svc.createCategory(ctxA, { name: 'Mains', displayOrder: 1 });
  const item = svc.createMenuItem(ctxA, { categoryId: cat.id, name: 'Thali', priceInr: '200.00' });
  const area = svc.createDiningArea(ctxA, { name: 'Main' });
  const tbl = svc.createTable(ctxA, { diningAreaId: area.id, tableNumber: 'T1', name: 'One', capacity: 2 });

  // Idempotent retry produces only 1 order
  const firstOrder = svc.createPublicQrOrder(restA.slug, tbl.qrToken.token, {
    idempotencyKey: 'retry-key-123',
    items: [{ menuItemId: item.id, quantity: 1 }],
  });
  const retryOrder = svc.createPublicQrOrder(restA.slug, tbl.qrToken.token, {
    idempotencyKey: 'retry-key-123',
    items: [{ menuItemId: item.id, quantity: 1 }],
  });
  assert.equal(firstOrder.order.id, retryOrder.order.id);
  assert.equal(retryOrder.deduplicated, true);

  // Customer clicking "I have paid via UPI" MUST NOT mark bill PAID
  const upiNotice = svc.customerMarkUpiSubmitted(restA.slug, firstOrder.order.id, tbl.qrToken.token);
  assert.equal(upiNotice.paymentStatus, PaymentStatus.PENDING);

  // Staff verifies UPI payment -> becomes PAID
  const billing = svc.listBillsAndPayments(ctxA);
  const payResult = svc.recordPayment(ctxA, {
    billId: billing.bills[0].id,
    method: PaymentMethod.UPI,
    amountInr: billing.bills[0].totalPayableInr,
    referenceId: 'UTR-991122',
  });
  assert.equal(payResult.bill.paymentStatus, PaymentStatus.PAID);
});

test('Backup and safe restore restores Restaurant A without affecting Restaurant B', async () => {
  const { svc, ctxA, ctxB } = setupTwoTenants();

  const catA = svc.createCategory(ctxA, { name: 'Original A Cat', displayOrder: 1 });
  svc.createMenuItem(ctxA, { categoryId: catA.id, name: 'Original Dish A', priceInr: '150.00' });

  const catB = svc.createCategory(ctxB, { name: 'Original B Cat', displayOrder: 1 });
  svc.createMenuItem(ctxB, { categoryId: catB.id, name: 'Original Dish B', priceInr: '250.00' });

  // Create backup for Restaurant A
  const jobA = await svc.createBackup(ctxA);
  const zipBase64 = (await svc.downloadBackup(ctxA, jobA.id)).buffer.toString('base64');

  // Modify Restaurant A after backup
  svc.createMenuItem(ctxA, { categoryId: catA.id, name: 'Added After Backup', priceInr: '999.00' });
  assert.equal(svc.listMenu(ctxA).items.length, 2);

  // Restore Restaurant A backup
  const restored = await svc.executeRestore(ctxA, zipBase64);
  assert.ok(restored.preRestoreBackupId);

  // Verify Restaurant A is back to 1 item and Restaurant B is untouched
  const menuAAfter = svc.listMenu(ctxA);
  assert.equal(menuAAfter.items.length, 1);
  assert.equal(menuAAfter.items[0].name, 'Original Dish A');

  const menuBAfter = svc.listMenu(ctxB);
  assert.equal(menuBAfter.items.length, 1);
  assert.equal(menuBAfter.items[0].name, 'Original Dish B');
});

// ---------------------------------------------------------------------------
// Persistence: safe saves when several server instances share one database
// ---------------------------------------------------------------------------
import { DataStoreManager, StoreConflictError, StoreState } from '../apps/api/src/store';
import { MemoryBlobStore, MemoryStateBackend } from '../apps/api/src/persistence';

test('Two server instances cannot silently overwrite each other (compare-and-swap)', async () => {
  const shared = new MemoryStateBackend<StoreState>();
  const blobs = new MemoryBlobStore();
  const a = new DataStoreManager({ backend: shared, blobs });
  const b = new DataStoreManager({ backend: shared, blobs });
  await a.ensureLoaded();
  await b.ensureLoaded();

  // Both instances change data from the same starting version.
  a.getState().platformSettings.supportEmail = 'from-a@example.com';
  a.save();
  b.getState().platformSettings.supportEmail = 'from-b@example.com';
  b.save();

  await a.flush(); // first writer wins
  await assert.rejects(() => b.flush(), StoreConflictError); // second is told to retry, not lost silently

  // After the conflict B reloads A's data and can safely redo its change.
  await b.ensureLoaded();
  assert.equal(b.getState().platformSettings.supportEmail, 'from-a@example.com');
  b.getState().platformSettings.supportEmail = 'from-b@example.com';
  b.save();
  await b.flush();

  await a.ensureLoaded(); // cheap version check -> picks up B's change
  assert.equal(a.getState().platformSettings.supportEmail, 'from-b@example.com');
});

test('Backups are stored in blob storage, not inside the app state', async () => {
  const { svc, ctxA, storeManager } = setupTwoTenants();
  const job = await svc.createBackup(ctxA);
  assert.equal(storeManager.getState().backupBlobs, undefined);
  const file = await svc.downloadBackup(ctxA, job.id);
  assert.ok(file.buffer.length > 100);
  assert.equal(JSON.stringify(storeManager.getState()).includes('UEsDB'), false); // no base64 zip in state
});
