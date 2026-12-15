import { useState, useCallback } from "react";
import { MdCheckCircle, MdError, MdClose, MdAccountBalanceWallet } from "react-icons/md";
import { PiHandWithdrawLight } from "react-icons/pi";
import { RiTimeLine, RiBankLine } from "react-icons/ri";
import { TbInfoCircle, TbShieldCheck } from "react-icons/tb";
import { vendorApi } from "../utils/api";

/* ─────────────────────────────────────────────────────
   Inline styles scoped to WithdrawModal (wm- prefix)
   so they work even if no external CSS file is linked.
───────────────────────────────────────────────────── */
const S = {
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(15,23,42,0.55)",
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "center",
    padding: 0,
    animation: "wmOverlayIn 0.25s ease",
  },
  sheet: {
    width: "100%",
    maxWidth: 480,
    background: "#fff",
    borderRadius: "24px 24px 0 0",
    padding: "0 0 32px",
    maxHeight: "92vh",
    overflowY: "auto",
    animation: "wmSheetUp 0.32s cubic-bezier(0.34,1.56,0.64,1)",
    fontFamily: "'DM Sans', sans-serif",
  },
  handle: {
    width: 40,
    height: 4,
    background: "#e2e8f0",
    borderRadius: 2,
    margin: "14px auto 0",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "20px 24px 0",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 14,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    background: "#eff6ff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  title: {
    fontFamily: "'Sora', sans-serif",
    fontSize: 17,
    fontWeight: 700,
    color: "#1e293b",
  },
  sub: {
    fontSize: 12,
    color: "#94a3b8",
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: "50%",
    border: "1.5px solid #e2e8f0",
    background: "#f8fafc",
    color: "#64748b",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    flexShrink: 0,
    transition: "all 0.15s",
  },
  body: {
    padding: "20px 24px 0",
  },
  infoBox: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    background: "linear-gradient(135deg, #eff6ff, #dbeafe)",
    border: "1px solid rgba(59,130,246,0.2)",
    borderRadius: 12,
    padding: "12px 14px",
    fontSize: 13,
    color: "#1e40af",
    lineHeight: 1.55,
    marginBottom: 16,
  },
  summary: {
    background: "#f8fafc",
    borderRadius: 12,
    padding: "4px 0",
    marginBottom: 18,
    overflow: "hidden",
  },
  summaryRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 14px",
    fontSize: 13,
    color: "#475569",
    borderBottom: "1px solid #f1f5f9",
  },
  summaryRowLast: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 14px",
    fontSize: 13,
    color: "#475569",
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    marginBottom: 8,
  },
  amountRow: (hasError) => ({
    display: "flex",
    alignItems: "center",
    border: `2px solid ${hasError ? "#ef4444" : "rgba(59,130,246,0.25)"}`,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 10,
    transition: "border-color 0.2s",
  }),
  amountPrefix: {
    padding: "0 14px",
    fontSize: 18,
    fontWeight: 700,
    color: "#2563eb",
    background: "#eff6ff",
    height: 52,
    display: "flex",
    alignItems: "center",
    borderRight: "1px solid rgba(59,130,246,0.15)",
    fontFamily: "'Sora', sans-serif",
  },
  amountInput: {
    flex: 1,
    border: "none",
    outline: "none",
    padding: "0 16px",
    fontSize: 22,
    fontWeight: 700,
    fontFamily: "'Sora', sans-serif",
    color: "#1e293b",
    height: 52,
    background: "transparent",
    width: "100%",
  },
  chips: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 16,
  },
  chip: (active) => ({
    padding: "6px 14px",
    borderRadius: 50,
    border: `1.5px solid ${active ? "transparent" : "rgba(37,99,235,0.3)"}`,
    background: active ? "linear-gradient(135deg,#1e40af,#3b82f6)" : "#fff",
    color: active ? "#fff" : "#2563eb",
    fontSize: 12,
    fontWeight: 600,
    fontFamily: "'DM Sans', sans-serif",
    cursor: "pointer",
    transition: "all 0.15s",
  }),
  errorMsg: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    color: "#ef4444",
    fontSize: 12,
    fontWeight: 500,
    marginBottom: 14,
  },
  methodLabel: {
    fontSize: 12,
    fontWeight: 600,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    marginBottom: 10,
  },
  methodCard: (selected) => ({
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "12px 14px",
    borderRadius: 14,
    border: `2px solid ${selected ? "#2563eb" : "#e2e8f0"}`,
    background: selected ? "#eff6ff" : "#fff",
    cursor: "pointer",
    marginBottom: 8,
    transition: "all 0.15s",
  }),
  methodIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    background: "linear-gradient(135deg,#1e40af,#3b82f6)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  methodName: {
    fontSize: 13,
    fontWeight: 600,
    color: "#1e293b",
  },
  methodValue: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 2,
  },
  methodRadio: (selected) => ({
    width: 18,
    height: 18,
    borderRadius: "50%",
    border: `2px solid ${selected ? "#2563eb" : "#cbd5e1"}`,
    background: selected ? "#2563eb" : "#fff",
    marginLeft: "auto",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.15s",
  }),
  methodRadioDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#fff",
  },
  actions: {
    display: "flex",
    gap: 10,
    paddingTop: 8,
  },
  btnCancel: {
    flex: 1,
    padding: 13,
    borderRadius: 14,
    border: "1.5px solid #e2e8f0",
    background: "#fff",
    color: "#64748b",
    fontSize: 14,
    fontWeight: 600,
    fontFamily: "'DM Sans', sans-serif",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    transition: "all 0.15s",
  },
  btnPrimary: (disabled) => ({
    flex: 2,
    padding: 13,
    borderRadius: 14,
    border: "none",
    background: disabled
      ? "rgba(37,99,235,0.4)"
      : "linear-gradient(135deg,#1e40af,#3b82f6)",
    color: "#fff",
    fontSize: 14,
    fontWeight: 600,
    fontFamily: "'DM Sans', sans-serif",
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    boxShadow: disabled ? "none" : "0 4px 14px rgba(37,99,235,0.3)",
    transition: "opacity 0.2s, transform 0.1s",
    opacity: disabled ? 0.6 : 1,
  }),
  confirmCard: {
    background: "#f8fafc",
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  confirmAmount: {
    fontFamily: "'Sora', sans-serif",
    fontSize: 36,
    fontWeight: 700,
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 4,
  },
  confirmLabel: {
    textAlign: "center",
    fontSize: 12,
    color: "#94a3b8",
    marginBottom: 16,
  },
  confirmDivider: {
    height: 1,
    background: "#e2e8f0",
    marginBottom: 14,
  },
  confirmRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 0",
    fontSize: 13,
    color: "#64748b",
  },
  warningBox: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    background: "linear-gradient(135deg,#fffbeb,#fef3c7)",
    border: "1px solid rgba(245,158,11,0.25)",
    borderRadius: 12,
    padding: "12px 14px",
    fontSize: 12,
    color: "#92400e",
    lineHeight: 1.55,
    marginBottom: 16,
  },
  successWrap: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    padding: "16px 0 8px",
  },
  successRing: {
    width: 72,
    height: 72,
    borderRadius: "50%",
    background: "#eff6ff",
    border: "2px solid rgba(37,99,235,0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    animation: "wmPopIn 0.4s cubic-bezier(0.34,1.56,0.64,1)",
  },
  successTitle: {
    fontFamily: "'Sora', sans-serif",
    fontSize: 22,
    fontWeight: 700,
    color: "#1e293b",
    marginBottom: 10,
  },
  successDesc: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 1.6,
    maxWidth: 280,
    marginBottom: 20,
  },
  successRef: {
    background: "#eff6ff",
    color: "#2563eb",
    border: "1px solid rgba(37,99,235,0.2)",
    borderRadius: 8,
    padding: "8px 16px",
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.5px",
    marginBottom: 20,
  },
  btnDone: {
    width: "100%",
    padding: 14,
    borderRadius: 14,
    border: "none",
    background: "linear-gradient(135deg,#1e40af,#3b82f6)",
    color: "#fff",
    fontSize: 15,
    fontWeight: 600,
    fontFamily: "'DM Sans', sans-serif",
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(37,99,235,0.3)",
    transition: "opacity 0.2s",
  },
  spinner: {
    width: 18,
    height: 18,
    border: "2px solid rgba(255,255,255,0.4)",
    borderTopColor: "#fff",
    borderRadius: "50%",
    display: "inline-block",
    animation: "wmSpin 0.7s linear infinite",
  },
  stepsWrap: {
    display: "flex",
    alignItems: "center",
    padding: "20px 24px 0",
    position: "relative",
  },
  stepLine: {
    position: "absolute",
    top: 34,
    left: 44,
    right: 44,
    height: 1,
    background: "#e2e8f0",
    zIndex: 0,
  },
  stepItem: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 6,
    position: "relative",
    zIndex: 1,
  },
  stepDot: (state) => ({
    width: 28,
    height: 28,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 600,
    background: state === "active" ? "#1e40af" : state === "done" ? "#059669" : "#f1f5f9",
    color: state === "active" || state === "done" ? "#fff" : "#94a3b8",
    border: `2px solid ${state === "active" ? "#1e40af" : state === "done" ? "#059669" : "#e2e8f0"}`,
    transition: "all 0.2s",
  }),
  stepLabel: (active) => ({
    fontSize: 10,
    fontWeight: 500,
    color: active ? "#1e40af" : "#94a3b8",
    fontFamily: "'DM Sans', sans-serif",
    textTransform: "uppercase",
    letterSpacing: "0.4px",
  }),
};

/* ── keyframe injection ── */
if (typeof document !== "undefined" && !document.getElementById("wm-keyframes")) {
  const style = document.createElement("style");
  style.id = "wm-keyframes";
  style.textContent = `
    @keyframes wmOverlayIn { from { opacity:0 } to { opacity:1 } }
    @keyframes wmSheetUp   { from { transform:translateY(60px); opacity:0 } to { transform:translateY(0); opacity:1 } }
    @keyframes wmPopIn     { from { transform:scale(0.5); opacity:0 } to { transform:scale(1); opacity:1 } }
    @keyframes wmSpin      { to { transform:rotate(360deg) } }
    @media (min-width:520px) {
      .wm-sheet-desktop { border-radius:24px !important; }
      .wm-overlay-desktop { align-items:center !important; padding:20px !important; }
    }
  `;
  document.head.appendChild(style);
}

/* ── Helper ── */
const fmt = (v) =>
  Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

/* ═══════════════════════════════════════════════════ */
const WithdrawModal = ({ wallet = {}, methods = [], onClose, onSuccess }) => {
  const [step, setStep]       = useState(1); // 1=amount, 2=confirm, 3=success
  const [amount, setAmount]   = useState("");
  const [method, setMethod]   = useState(methods[0]?.id || "");
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);
  const [ref, setRef]         = useState("");

  const MAX = wallet.availableBalance || 0;
  const MIN = 100;

  const chips = [250, 500, 1000, 2000].filter((c) => c <= MAX);

  const validate = () => {
    const val = parseFloat(amount);
    if (!amount || isNaN(val)) { setError("Please enter a withdrawal amount."); return false; }
    if (val < MIN)              { setError(`Minimum withdrawal is ₹ ${MIN}.`);   return false; }
    if (val > MAX)              { setError(`Exceeds available balance of ₹ ${fmt(MAX)}.`); return false; }
    if (!method && methods.length > 0) { setError("Please select a payment method."); return false; }
    setError("");
    return true;
  };

  const handleNext = () => {
    if (validate()) setStep(2);
  };

  const handleConfirm = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await vendorApi.requestWithdrawal(parseFloat(amount));
      const refNo = res?.requestId ? `WDL-${String(res.requestId).slice(-7).toUpperCase()}` : "WDL-" + Math.random().toString(36).slice(2, 9).toUpperCase();
      setRef(refNo);
      setStep(3);
      onSuccess && onSuccess(parseFloat(amount));
    } catch (e) {
      setError(e.response?.data?.message || e.message || "Withdrawal failed. Please try again.");
      setStep(1);
    } finally {
      setLoading(false);
    }
  }, [amount, onSuccess]);

  const selectedMethod = methods.find((m) => m.id === method) || methods[0];
  const val = parseFloat(amount) || 0;

  /* ── desktop sheet tweak via window width ── */
  const isDesktop = typeof window !== "undefined" && window.innerWidth >= 520;
  const sheetStyle = {
    ...S.sheet,
    ...(isDesktop ? { borderRadius: 24 } : {}),
  };
  const overlayStyle = {
    ...S.overlay,
    ...(isDesktop ? { alignItems: "center", padding: 20 } : {}),
  };

  const STEPS = [
    { label: "Amount",  n: 1 },
    { label: "Confirm", n: 2 },
    { label: "Done",    n: 3 },
  ];

  return (
    <div style={overlayStyle} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={sheetStyle}>
        {/* Handle */}
        <div style={S.handle} />

        {/* Header */}
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>
              <PiHandWithdrawLight size={22} color="#2563eb" />
            </div>
            <div>
              <div style={S.title}>Withdraw Funds</div>
              <div style={S.sub}>Transfer to your bank account</div>
            </div>
          </div>
          <button style={S.closeBtn} onClick={onClose}>
            <MdClose size={16} />
          </button>
        </div>

        {/* Step Indicator */}
        <div style={S.stepsWrap}>
          <div style={S.stepLine} />
          {STEPS.map((s) => {
            const state = s.n < step ? "done" : s.n === step ? "active" : "idle";
            return (
              <div key={s.n} style={S.stepItem}>
                <div style={S.stepDot(state)}>
                  {state === "done" ? "✓" : s.n}
                </div>
                <div style={S.stepLabel(s.n === step)}>{s.label}</div>
              </div>
            );
          })}
        </div>

        {/* ── Body ── */}
        <div style={S.body}>

          {/* ── STEP 1: Amount ── */}
          {step === 1 && (
            <>
              <div style={S.infoBox}>
                <TbInfoCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Withdrawals are processed within <strong>1–2 business days</strong>.
                  Minimum withdrawal is <strong>₹ {MIN}</strong>.
                </span>
              </div>

              <div style={S.summary}>
                <div style={S.summaryRow}>
                  <span>Available Balance</span>
                  <strong style={{ color: "#1e40af", fontFamily: "'Sora', sans-serif" }}>
                    ₹ {fmt(MAX)}
                  </strong>
                </div>
                {wallet.processingBalance > 0 && (
                  <div style={S.summaryRow}>
                    <span>Processing</span>
                    <strong style={{ color: "#3b82f6" }}>₹ {fmt(wallet.processingBalance)}</strong>
                  </div>
                )}
                <div style={S.summaryRowLast}>
                  <span>Min / Max</span>
                  <strong>₹ {MIN} / ₹ {fmt(MAX)}</strong>
                </div>
              </div>

              <div style={S.fieldLabel}>Withdrawal Amount</div>
              <div style={S.amountRow(!!error && !amount)}>
                <div style={S.amountPrefix}>₹</div>
                <input
                  type="number"
                  placeholder="0"
                  value={amount}
                  min={MIN}
                  max={MAX}
                  onChange={(e) => { setAmount(e.target.value); setError(""); }}
                  style={S.amountInput}
                />
              </div>

              {chips.length > 0 && (
                <div style={S.chips}>
                  {chips.map((c) => (
                    <button
                      key={c}
                      style={S.chip(parseFloat(amount) === c)}
                      onClick={() => { setAmount(String(c)); setError(""); }}
                    >
                      ₹ {c.toLocaleString("en-IN")}
                    </button>
                  ))}
                  <button
                    style={S.chip(parseFloat(amount) === MAX)}
                    onClick={() => { setAmount(String(MAX)); setError(""); }}
                  >
                    Max
                  </button>
                </div>
              )}

              {error && (
                <div style={S.errorMsg}>
                  <MdError size={13} /> {error}
                </div>
              )}

              {/* Payment Method */}
              {methods.length > 0 && (
                <>
                  <div style={{ ...S.methodLabel, marginTop: 4 }}>Payout Method</div>
                  {methods.map((m) => (
                    <div
                      key={m.id}
                      style={S.methodCard(method === m.id)}
                      onClick={() => setMethod(m.id)}
                    >
                      <div style={S.methodIcon}>
                        <RiBankLine size={16} color="#fff" />
                      </div>
                      <div>
                        <div style={S.methodName}>{m.label || m.type || "Bank Account"}</div>
                        <div style={S.methodValue}>{m.value || m.details || "—"}</div>
                      </div>
                      <div style={S.methodRadio(method === m.id)}>
                        {method === m.id && <div style={S.methodRadioDot} />}
                      </div>
                    </div>
                  ))}
                </>
              )}

              <div style={S.actions}>
                <button style={S.btnCancel} onClick={onClose}>Cancel</button>
                <button style={S.btnPrimary(!amount || parseFloat(amount) <= 0)} onClick={handleNext}>
                  Review &amp; Confirm →
                </button>
              </div>
            </>
          )}

          {/* ── STEP 2: Confirm ── */}
          {step === 2 && (
            <>
              <div style={S.confirmCard}>
                <div style={S.confirmAmount}>₹ {fmt(val)}</div>
                <div style={S.confirmLabel}>Withdrawal Amount</div>
                <div style={S.confirmDivider} />
                <div style={S.confirmRow}>
                  <span>Payout To</span>
                  <strong>
                    {selectedMethod
                      ? (selectedMethod.value || selectedMethod.type || "Bank Account")
                      : "Default Account"}
                  </strong>
                </div>
                <div style={S.confirmRow}>
                  <span>Processing Time</span>
                  <strong style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <RiTimeLine size={13} color="#3b82f6" /> 1–2 Business Days
                  </strong>
                </div>
                <div style={S.confirmRow}>
                  <span>Balance After</span>
                  <strong style={{ color: "#1e40af", fontFamily: "'Sora', sans-serif" }}>
                    ₹ {fmt(MAX - val)}
                  </strong>
                </div>
              </div>

              <div style={S.warningBox}>
                <TbShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Please confirm this withdrawal. Once submitted, the funds will be
                  transferred to your registered bank account within 1–2 business days.
                </span>
              </div>

              {error && (
                <div style={S.errorMsg}>
                  <MdError size={13} /> {error}
                </div>
              )}

              <div style={S.actions}>
                <button style={S.btnCancel} onClick={() => setStep(1)} disabled={loading}>
                  ← Back
                </button>
                <button style={S.btnPrimary(loading)} onClick={handleConfirm} disabled={loading}>
                  {loading
                    ? <><div style={S.spinner} /> Processing…</>
                    : <><PiHandWithdrawLight size={15} /> Confirm Withdrawal</>}
                </button>
              </div>
            </>
          )}

          {/* ── STEP 3: Success ── */}
          {step === 3 && (
            <div style={S.successWrap}>
              <div style={S.successRing}>
                <MdCheckCircle size={34} color="#2563eb" />
              </div>
              <div style={S.successTitle}>Withdrawal Initiated!</div>
              <div style={S.successDesc}>
                ₹ {fmt(val)} will be credited to your bank account within 1–2 business days.
              </div>
              <div style={S.successRef}>{ref}</div>
              <button style={S.btnDone} onClick={onClose}>
                Done ✓
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default WithdrawModal;
