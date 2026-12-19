import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { CashReconciliationService } from '../src/server/services/CashReconciliationService';
import { DailyCashLogModel } from '../src/server/models/DailyCashLog';
import { DayBookEntryModel } from '../src/server/models/DayBookEntry';
import { ExpenseModel } from '../src/server/models/Expense';
import { BillerModel } from '../src/server/models/Biller';
import { parseEntryDate } from '../src/server/utils/dateUtils';

const MONGO_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shop_cashbook';

// Isolated future test dates so live shop data is untouched
const DAY_N = '2099-05-10';
const DAY_N1 = '2099-05-11';
const DAY_ZERO = '2099-05-12';
const DAY_NEG = '2099-05-13';

async function cleanup() {
  await DailyCashLogModel.deleteMany({
    date: { $in: [DAY_N, DAY_N1, DAY_ZERO, DAY_NEG] },
  });
  await ExpenseModel.deleteMany({
    expenseDate: { $in: [DAY_N, DAY_N1, DAY_ZERO, DAY_NEG] },
  });
  await DayBookEntryModel.deleteMany({
    monthKey: '2099-05',
  });
  await BillerModel.deleteMany({
    name: '__TEST_RECON_BILLER__',
  });
}

async function run() {
  await mongoose.connect(MONGO_URI);
  await cleanup();

  try {
    const testAccountId = new mongoose.Types.ObjectId();

    const testBiller = await BillerModel.create({
      name: '__TEST_RECON_BILLER__',
      role: 'Cashier',
      isActive: true,
    });

    // =========================================================================
    // TEST 1: Baseline Check
    // ₹1,00,000 opening balance, 25,000 sales, 10,000 expenses
    // Verify: Net balance is +15,000, Closing Cash is 1,15,000
    // =========================================================================
    await CashReconciliationService.updateOpeningBalance({
      date: DAY_N,
      bank: 60000,
      hand: 30000,
      wallet: 10000,
      reason: 'Baseline test opening',
    });

    await DayBookEntryModel.create({
      billerId: testBiller._id,
      accountId: testAccountId,
      amount: 25000,
      paymentMode: 'CASH',
      date: parseEntryDate(DAY_N),
      monthKey: '2099-05',
      remarks: 'Baseline sale',
    });

    await CashReconciliationService.createExpense({
      date: DAY_N,
      category: 'operational',
      amount: 10000,
      notes: 'Baseline operational expense',
    });

    const dayNWorkspace = await CashReconciliationService.getWorkspace(DAY_N);
    assert.equal(dayNWorkspace.currentLog.openingBalance, 100000, 'Day N opening should be 1,00,000');
    assert.equal(dayNWorkspace.currentLog.totalSales, 25000, 'Day N sales should be 25,000');
    assert.equal(dayNWorkspace.currentLog.totalExpenses, 10000, 'Day N expenses should be 10,000');
    assert.equal(dayNWorkspace.currentLog.netBalance, 15000, 'Day N net balance should be +15,000');
    assert.equal(dayNWorkspace.currentLog.closingCash, 115000, 'Day N closing cash should be 1,15,000');
    console.log('✓ Test 1 Passed: Baseline Check (Opening 1,00,000 | Sales 25,000 | Exp 10,000 | Net +15,000 | Closing 1,15,000)');

    // =========================================================================
    // TEST 2: Automated 12:00 AM Carryover + Midnight Override
    // Auto-open Day N+1 (inherits 1,15,000), add 5,000 sale & 2,000 expense on N+1 (Net +3,000, Closing 1,18,000).
    // Then change Day N's Closing Cash to 1,20,000.
    // Verify: Day N+1's Opening Balance updates to 1,20,000 automatically,
    // and Day N+1's Net Balance (+3,000) & Closing Cash (1,23,000) adjust immediately.
    // =========================================================================
    await DayBookEntryModel.create({
      billerId: testBiller._id,
      accountId: testAccountId,
      amount: 5000,
      paymentMode: 'CASH',
      date: parseEntryDate(DAY_N1),
      monthKey: '2099-05',
      remarks: 'Day N+1 sale',
    });

    await CashReconciliationService.createExpense({
      date: DAY_N1,
      category: 'utility',
      amount: 2000,
      notes: 'Day N+1 utility expense',
    });

    const beforeOverrideN1 = await CashReconciliationService.getWorkspace(DAY_N1);
    assert.equal(beforeOverrideN1.currentLog.openingBalance, 115000, 'Day N+1 auto-opening should be 1,15,000');
    assert.equal(beforeOverrideN1.currentLog.netBalance, 3000, 'Day N+1 net balance should be +3,000');
    assert.equal(beforeOverrideN1.currentLog.closingCash, 118000, 'Day N+1 closing cash should be 1,18,000');

    // Perform Midnight Override on Day N to 1,20,000
    await CashReconciliationService.overrideClosingCash({
      date: DAY_N,
      closingCash: 120000,
      reason: 'Post-hours deposit override test',
    });

    const afterOverrideN1 = await CashReconciliationService.getWorkspace(DAY_N1);
    assert.equal(afterOverrideN1.currentLog.openingBalance, 120000, 'Day N+1 opening must auto-update to 1,20,000');
    assert.equal(afterOverrideN1.currentLog.netBalance, 3000, 'Day N+1 net balance must remain +3,000');
    assert.equal(afterOverrideN1.currentLog.closingCash, 123000, 'Day N+1 closing cash must adjust to 1,23,000');
    console.log('✓ Test 2 Passed: Midnight Override (Day N -> 1,20,000 cascaded to Day N+1 Opening 1,20,000 & Closing 1,23,000)');

    // =========================================================================
    // TEST 3: Zero-Cash / No-Data Test
    // Day with 0 sales and 0 expenses must carry forward 1,23,000 cleanly without NaN/crashes
    // =========================================================================
    const zeroDay = await CashReconciliationService.getWorkspace(DAY_ZERO);
    assert.equal(zeroDay.currentLog.openingBalance, 123000, 'Zero day opening should carry forward 1,23,000');
    assert.equal(zeroDay.currentLog.totalSales, 0, 'Zero day sales should be 0');
    assert.equal(zeroDay.currentLog.totalExpenses, 0, 'Zero day expenses should be 0');
    assert.equal(zeroDay.currentLog.netBalance, 0, 'Zero day net balance should be 0');
    assert.equal(zeroDay.currentLog.closingCash, 123000, 'Zero day closing cash should be 1,23,000');
    console.log('✓ Test 3 Passed: Zero-Cash / No-Data Test (Sales 0 | Exp 0 | Net 0 | Closing 1,23,000)');

    // =========================================================================
    // TEST 4: Negative Balance Check (Cash-out Day)
    // Expenses (30,000) exceed Sales (5,000) -> Net Balance = -25,000
    // Closing Cash = 1,23,000 + (-25,000) = 98,000
    // =========================================================================
    await DayBookEntryModel.create({
      billerId: testBiller._id,
      accountId: testAccountId,
      amount: 5000,
      paymentMode: 'CASH',
      date: parseEntryDate(DAY_NEG),
      monthKey: '2099-05',
      remarks: 'Cash-out day small sale',
    });

    await CashReconciliationService.createExpense({
      date: DAY_NEG,
      category: 'miscellaneous',
      amount: 30000,
      notes: 'Major vendor payout exceeding sales',
    });

    const negDay = await CashReconciliationService.getWorkspace(DAY_NEG);
    assert.equal(negDay.currentLog.openingBalance, 123000, 'Negative day opening should be 1,23,000');
    assert.equal(negDay.currentLog.totalSales, 5000, 'Negative day sales should be 5,000');
    assert.equal(negDay.currentLog.totalExpenses, 30000, 'Negative day expenses should be 30,000');
    assert.equal(negDay.currentLog.netBalance, -25000, 'Negative day net balance must be -25,000');
    assert.equal(negDay.currentLog.closingCash, 98000, 'Negative day closing cash must be 98,000');
    console.log('✓ Test 4 Passed: Negative Balance Check (Sales 5,000 | Exp 30,000 | Net -25,000 | Closing 98,000)');

    console.log('\nALL 4 RECONCILIATION TESTS PASSED SUCCESSFULLY.');
  } finally {
    await cleanup();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
