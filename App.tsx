import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Alert,
} from 'react-native';

type PendingExpense = {
  id: string;
  amount: number;
  merchant: string;
  body: string;
};

type Expense = PendingExpense & {
  category: string;
  note: string;
  createdAt: string;
};

const STORAGE_KEY = 'upi-expense-tracker.expenses';
const THEME_STORAGE_KEY = 'upi-expense-tracker.dark-mode';
const CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Other'];

function parseUpiSms(body: string, sender: string): PendingExpense | null {
  const lower = body.toLowerCase();
  if (
    !/(upi|imps|neft|debit|paid|payment|txn|transaction)/.test(lower) ||
    /(credited|received|refund|reversed)/.test(lower)
  ) {
    return null;
  }

  const amountMatch =
    body.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
    body.match(/(?:debited|paid|sent)\s+(?:by\s+)?(?:rs\.?|inr|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!amountMatch) return null;

  const amount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const merchantMatch =
    body.match(/(?:to|at|via)\s+([A-Za-z0-9][A-Za-z0-9 .&_-]{1,40}?)(?:\s+(?:on|via|ref|upi|txn|from)|\.|$)/i);

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    amount,
    merchant: merchantMatch?.[1]?.trim() || sender || 'Unknown merchant',
    body,
  };
}

export default function App() {
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [pending, setPending] = useState<PendingExpense | null>(null);
  const [manualAmount, setManualAmount] = useState('');
  const [manualMerchant, setManualMerchant] = useState('');
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState('Food');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [darkMode, setDarkMode] = useState(false);
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: 550,
      useNativeDriver: true,
    }).start();

    AsyncStorage.getItem(STORAGE_KEY).then((value) => {
      if (value) setExpenses(JSON.parse(value));
    });
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((value) => setDarkMode(value === 'true'))
      .catch(() => Alert.alert('Could not load appearance setting.'));

    if (Platform.OS !== 'android') return;
    const emitter = new NativeEventEmitter(NativeModules.SmsListener);
    const subscription = emitter.addListener('onSmsReceived', (sms: Object) => {
      const payload = sms as { body: string; sender: string };
      const parsed = parseUpiSms(payload.body, payload.sender);
      if (parsed) setPending(parsed);
    });
    return () => subscription.remove();
  }, []);

  async function toggleDarkMode() {
    const next = !darkMode;
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, String(next));
      setDarkMode(next);
    } catch {
      Alert.alert('Could not save appearance setting.');
    }
  }

  async function requestPermission() {
    if (Platform.OS !== 'android') return;
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      {
        title: 'SMS permission',
        message: 'Allow this app to detect UPI debit SMS and create expense prompts.',
        buttonPositive: 'Allow',
      },
    );
    setPermissionGranted(result === PermissionsAndroid.RESULTS.GRANTED);
  }

  async function saveExpense(expense: Expense) {
    const next = [expense, ...expenses];
    setExpenses(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  async function savePending() {
    if (!pending || !reason.trim()) return;
    await saveExpense({
      ...pending,
      category,
      note: reason.trim(),
      createdAt: new Date().toISOString(),
    });
    setPending(null);
    setReason('');
  }

  async function addManualExpense() {
    const amount = Number(manualAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !manualMerchant.trim()) return;
    await saveExpense({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      amount,
      merchant: manualMerchant.trim(),
      body: 'Manual entry',
      category,
      note: reason.trim() || 'Manual expense',
      createdAt: new Date().toISOString(),
    });
    setManualAmount('');
    setManualMerchant('');
    setReason('');
  }

  const now = new Date();
  const total = expenses
    .filter((expense) => {
      const date = new Date(expense.createdAt);
      return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
    })
    .reduce((sum, expense) => sum + expense.amount, 0);
  const colors = darkMode
    ? {
        background: '#10131c',
        surface: '#1b2030',
        text: '#f1f3f8',
        muted: '#a7afc2',
        border: '#3a4255',
        input: '#151a27',
        summary: '#222b4d',
        subtle: '#191e2b',
      }
    : {
        background: '#f5f6fa',
        surface: '#fff',
        text: '#192238',
        muted: '#778096',
        border: '#e6e9f0',
        input: '#f8f9fc',
        summary: '#222b4d',
        subtle: '#f1f3f8',
      };
  const monthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Animated.View
          style={{
            opacity: entrance,
            transform: [
              {
                translateY: entrance.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
        <View style={styles.header}>
          <View>
            <Text style={[styles.eyebrow, { color: colors.muted }]}>PERSONAL FINANCE</Text>
            <Text style={[styles.title, { color: colors.text }]}>Expense Tracker</Text>
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: darkMode }}
            onPress={toggleDarkMode}
            style={[styles.themeToggle, { borderColor: colors.border }]}
          >
            <Text style={[styles.themeToggleText, { color: colors.text }]}>
              {darkMode ? 'Light' : 'Night'}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.monthLabel, { color: colors.muted }]}>{monthLabel}</Text>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <Text style={styles.heroLabel}>TOTAL SPENT</Text>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>THIS MONTH</Text>
            </View>
          </View>
          <Text style={styles.heroAmount}>₹{total.toLocaleString('en-IN')}</Text>
          <View style={styles.heroDivider} />
          <View style={styles.heroFoot}>
            <Text style={styles.heroFootLabel}>Recorded expenses</Text>
            <Text style={styles.heroFootValue}>{expenses.length}</Text>
          </View>
        </View>

        {Platform.OS === 'android' && (
          <View style={[styles.smsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.smsCopy}>
              <Text style={[styles.smsTitle, { color: colors.text }]}>Automatic tracking</Text>
              <Text style={[styles.smsDescription, { color: colors.muted }]}>
                {permissionGranted ? 'SMS detection is turned on' : 'Detect UPI payments from bank SMS'}
              </Text>
            </View>
            <Pressable
              style={[styles.smsButton, permissionGranted && styles.smsButtonEnabled]}
              onPress={requestPermission}
            >
              <Text style={styles.smsButtonText}>{permissionGranted ? 'On' : 'Enable'}</Text>
            </Pressable>
          </View>
        )}

        {pending ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>New UPI payment</Text>
            <Text style={[styles.pendingAmount, { color: colors.text }]}>₹{pending.amount.toLocaleString('en-IN')}</Text>
            <Text style={[styles.merchant, { color: colors.muted }]}>{pending.merchant}</Text>
            <Text style={[styles.fieldLabel, { color: colors.text }]}>What was it for?</Text>
            <View style={styles.chips}>
              {CATEGORIES.map((item) => (
                <Pressable
                  key={item}
                  style={[
                    styles.chip,
                    { backgroundColor: colors.input, borderColor: colors.border },
                    category === item && styles.chipSelected,
                  ]}
                  onPress={() => setCategory(item)}
                >
                  <Text style={[styles.chipText, { color: colors.muted }, category === item && styles.chipTextSelected]}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Example: Dinner with friends"
              placeholderTextColor={colors.muted}
              style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
            />
            <Pressable style={styles.primaryButton} onPress={savePending} disabled={!reason.trim()}>
              <Text style={styles.primaryButtonText}>Save expense</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} onPress={() => setPending(null)}>
              <Text style={[styles.secondaryButtonText, { color: colors.muted }]}>Skip</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Add an expense</Text>
                <Text style={[styles.sectionSubtitle, { color: colors.muted }]}>Keep your spending in check</Text>
              </View>
              <View style={[styles.addIcon, { backgroundColor: colors.summary }]}>
                <Text style={styles.addIconText}>+</Text>
              </View>
            </View>
            <Text style={[styles.fieldLabel, { color: colors.text }]}>Amount</Text>
            <TextInput
              value={manualAmount}
              onChangeText={setManualAmount}
              placeholder="0.00"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              style={[styles.input, styles.amountInput, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.text }]}>Merchant or description</Text>
            <TextInput
              value={manualMerchant}
              onChangeText={setManualMerchant}
              placeholder="e.g. Coffee shop"
              placeholderTextColor={colors.muted}
              style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.text }]}>Category</Text>
            <View style={styles.chips}>
              {CATEGORIES.map((item) => (
                <Pressable
                  key={item}
                  style={[
                    styles.chip,
                    { backgroundColor: colors.input, borderColor: colors.border },
                    category === item && styles.chipSelected,
                  ]}
                  onPress={() => setCategory(item)}
                >
                  <Text style={[styles.chipText, { color: colors.muted }, category === item && styles.chipTextSelected]}>{item}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.primaryButton} onPress={addManualExpense}>
              <Text style={styles.primaryButtonText}>Add expense</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.activityHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent activity</Text>
          <Text style={[styles.activityCount, { color: colors.muted }]}>{expenses.length} {expenses.length === 1 ? 'entry' : 'entries'}</Text>
        </View>

        {expenses.length === 0 ? (
          <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={styles.emptyIcon}>↗</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing here yet</Text>
            <Text style={[styles.emptyDescription, { color: colors.muted }]}>
              Add your first expense above and your activity will show up here.
            </Text>
          </View>
        ) : (
          expenses.map((expense) => (
            <View key={expense.id} style={[styles.expenseRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.categoryMark, { backgroundColor: colors.subtle }]}>
                <Text style={styles.categoryMarkText}>{expense.category.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.expenseDetails}>
                <Text style={[styles.expenseMerchant, { color: colors.text }]} numberOfLines={1}>{expense.merchant}</Text>
                <Text style={[styles.expenseNote, { color: colors.muted }]} numberOfLines={1}>{expense.category} · {expense.note}</Text>
              </View>
              <Text style={[styles.expenseAmount, { color: colors.text }]}>−₹{expense.amount.toLocaleString('en-IN')}</Text>
            </View>
          ))
        )}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 22, paddingTop: 58, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.7, marginBottom: 5 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.7 },
  themeToggle: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
  themeToggleText: { fontSize: 12, fontWeight: '700' },
  monthLabel: { fontSize: 13, marginBottom: 18 },
  heroCard: { backgroundColor: '#222b4d', borderRadius: 22, padding: 22, marginBottom: 16, shadowColor: '#10162a', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.16, shadowRadius: 16, elevation: 5 },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { color: '#b8bfd5', fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  heroBadge: { backgroundColor: '#343e62', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6 },
  heroBadgeText: { color: '#d5dcf4', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  heroAmount: { color: '#fff', fontSize: 36, fontWeight: '800', letterSpacing: -0.8, marginTop: 14 },
  heroDivider: { height: 1, backgroundColor: '#3a4363', marginVertical: 17 },
  heroFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroFootLabel: { color: '#b8bfd5', fontSize: 12 },
  heroFootValue: { color: '#fff', fontSize: 13, fontWeight: '700' },
  smsCard: { borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  smsCopy: { flex: 1, paddingRight: 10 },
  smsTitle: { fontSize: 13, fontWeight: '700' },
  smsDescription: { fontSize: 11, marginTop: 4 },
  smsButton: { backgroundColor: '#5b67d8', borderRadius: 11, paddingHorizontal: 15, paddingVertical: 10 },
  smsButtonEnabled: { backgroundColor: '#16866a' },
  smsButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, marginBottom: 25 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  sectionSubtitle: { fontSize: 12, marginTop: 4 },
  addIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  addIconText: { color: '#fff', fontSize: 23, fontWeight: '400', lineHeight: 26 },
  pendingAmount: { fontSize: 29, fontWeight: '800', marginTop: 8 },
  merchant: { fontSize: 13, marginTop: 4, marginBottom: 18 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 17 },
  chip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 8 },
  chipSelected: { backgroundColor: '#5b67d8', borderColor: '#5b67d8' },
  chipText: { fontSize: 11, fontWeight: '600' },
  chipTextSelected: { color: '#fff', fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, height: 48, marginBottom: 16, fontSize: 14 },
  amountInput: { fontSize: 18, fontWeight: '700' },
  primaryButton: { backgroundColor: '#5b67d8', borderRadius: 13, height: 49, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  secondaryButton: { alignItems: 'center', paddingTop: 13 },
  secondaryButtonText: { fontSize: 13, fontWeight: '700' },
  activityHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  activityCount: { fontSize: 11 },
  emptyState: { borderWidth: 1, borderRadius: 18, padding: 22, alignItems: 'center' },
  emptyIcon: { color: '#5b67d8', fontSize: 25, fontWeight: '700', marginBottom: 8 },
  emptyTitle: { fontSize: 14, fontWeight: '700' },
  emptyDescription: { fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 5 },
  expenseRow: { borderWidth: 1, borderRadius: 15, padding: 13, marginBottom: 9, flexDirection: 'row', alignItems: 'center' },
  categoryMark: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  categoryMarkText: { color: '#5b67d8', fontSize: 14, fontWeight: '800' },
  expenseDetails: { flex: 1, marginRight: 8 },
  expenseMerchant: { fontSize: 13, fontWeight: '700' },
  expenseNote: { fontSize: 11, marginTop: 4 },
  expenseAmount: { fontSize: 13, fontWeight: '800' },
});
