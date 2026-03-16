import { useState } from "react";
import { MdCheckCircle, MdError } from "react-icons/md";
import { RiArrowLeftLine, RiArrowRightLine } from "react-icons/ri";
import { TbCircleCheck } from "react-icons/tb";
import { PiHandWithdrawLight } from "react-icons/pi";
import { vendorApi }  from "../utils/api";
import { fmt, genRef } from "../utils/utils";

/* ─────────────────────────────────────────────────────
   WithdrawModal.jsx
   3-step withdrawal flow: Amount → Method → Confirm → Success
───────────────────────────────────────────────────── */

const MIN = 100;
const MAX = 500;

const WithdrawModal = ({ wallet, methods, onClose, onSuccess }) => {
  const [step,    setStep]    = useState(1);
  const [amount,  setAmount]  = useState("");
  const [method,  setMethod]  = useState(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");
  const [ref,     setRef]     = useState("");

  const available = Number(wallet?.availableBalance || 0);

  const quickAmounts = [...new Set([100, 200, 300, Math.min(MAX, Math.floor(available))])]
    .filter((v) => v >= MIN && v <= available);

  /* ── Validate amount ── */
  const validate = () => {
    const n = Number(amount);
    if (!n || isNaN(n))  return `Enter a valid amount`;
    if (n < MIN)         return `Minimum withdrawal is ₹${MIN}`;
    if (n > MAX)         return `Maximum per request is ₹${MAX}`;
    if (n > available)   return "Insufficient balance";
    return "";
  };

  const goStep2 = () => {
    const e = validate();
    if (e) { setError(e); return; }
    setError("");
    setStep(2);
  };

  const goStep3 = () => {
    if (!method) { setError("Please select a withdrawal method"); return; }
    setError("");
    setStep(3);
  };

  /* ── Submit withdrawal ── */
  const confirm = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await vendorApi.requestWithdrawal(Number(amount), method?.id);
      setRef(res.ref || genRef("WTH"));
      setStep(4);
      onSuccess(Number(amount));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />

        {/* Header */}
        {step < 4 && (
          <div className="modal-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="modal-header-icon" style={{ background: "#fff7ed" }}>
                <PiHandWithdrawLight size={18} color="#c2410c" />
              </div>
              <div>
                <div className="modal-title">Withdraw Funds</div>
                <div className="modal-sub">
                  Available: <strong>₹ {fmt(available)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step dots */}
        {step < 4 && (
          <div className="modal-steps">
            {["Amount", "Method", "Confirm"].map((s, i) => (
              <div key={s} className="modal-step-row">
                <div
                  className="modal-step-dot"
                  style={{
                    background: step > i + 1 ? "#15803d" : step === i + 1 ? "#e85d04" : "#f3f4f6",
                    color:      step >= i + 1 ? "#fff" : "#9ca3af",
                  }}
                >
                  {step > i + 1 ? <MdCheckCircle size={12} /> : i + 1}
                </div>
                <span className={`modal-step-label ${step === i + 1 ? "active" : ""}`}>{s}</span>
                {i < 2 && <div className="modal-step-line" />}
              </div>
            ))}
          </div>
        )}

        <div className="modal-body">

          {/* ═══ STEP 1: Amount ═══ */}
          {step === 1 && (
            <>
              <div className="info-rows">
                <div className="info-row"><span>Min withdrawal</span><strong>₹ {MIN}</strong></div>
                <div className="info-row"><span>Max per request</span><strong>₹ {MAX}</strong></div>
                <div className="info-row"><span>Processing time</span><strong>1–2 business days</strong></div>
              </div>

              <div className="field-label">Enter Amount</div>
              <div className="amount-input-row">
                <div className="amount-prefix">₹</div>
                <input
                  className="amount-input"
                  type="number"
                  placeholder="0"
                  autoFocus
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setError(""); }}
                />
              </div>

              {quickAmounts.length > 0 && (
                <div className="quick-chips">
                  {quickAmounts.map((q) => (
                    <button
                      key={q}
                      className={`quick-chip ${Number(amount) === q ? "active" : ""}`}
                      onClick={() => { setAmount(String(q)); setError(""); }}
                    >
                      ₹ {fmt(q)}{q === MAX ? " (Max)" : ""}
                    </button>
                  ))}
                </div>
              )}

              {error && <div className="field-error"><MdError size={13} /> {error}</div>}

              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={onClose}>Cancel</button>
                <button className="modal-btn-confirm btn-orange" onClick={goStep2}>
                  Continue <RiArrowRightLine size={14} />
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 2: Method ═══ */}
          {step === 2 && (
            <>
              <div className="field-label" style={{ marginTop: 4 }}>Select Method</div>

              {methods.length === 0 ? (
                <div className="empty-state-small">
                  <p>No bank details found. Please update your vendor profile.</p>
                </div>
              ) : (
                <div className="method-list">
                  {methods.map((m) => (
                    <div
                      key={m.id}
                      className={`method-card ${method?.id === m.id ? "selected" : ""}`}
                      onClick={() => { setMethod(m); setError(""); }}
                    >
                      <div className="method-icon">{m.icon}</div>
                      <div className="method-info">
                        <div className="method-name">{m.label}</div>
                        <div className="method-value">{m.value}</div>
                      </div>
                      <div className="method-radio">
                        {method?.id === m.id
                          ? <div className="radio-filled" />
                          : <div className="radio-empty" />}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {error && <div className="field-error"><MdError size={13} /> {error}</div>}

              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={() => setStep(1)}>
                  <RiArrowLeftLine size={13} /> Back
                </button>
                <button
                  className="modal-btn-confirm btn-orange"
                  onClick={goStep3}
                  disabled={methods.length === 0}
                >
                  Review <RiArrowRightLine size={14} />
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 3: Confirm ═══ */}
          {step === 3 && (
            <>
              <div className="confirm-box">
                <div className="confirm-amount">₹ {fmt(amount)}</div>
                <div className="confirm-amount-label">Withdrawal Amount</div>
                <div className="confirm-divider" />
                <div className="confirm-row">
                  <span>To</span>
                  <strong>{method?.icon} {method?.label} — {method?.value}</strong>
                </div>
                <div className="confirm-row">
                  <span>Processing</span>
                  <strong>1–2 business days</strong>
                </div>
                <div className="confirm-row highlight-row">
                  <span>You receive</span>
                  <strong>₹ {fmt(amount)}</strong>
                </div>
              </div>

              {error && <div className="field-error"><MdError size={13} /> {error}</div>}

              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={() => setStep(2)} disabled={loading}>
                  <RiArrowLeftLine size={13} /> Back
                </button>
                <button
                  className="modal-btn-confirm btn-orange"
                  onClick={confirm}
                  disabled={loading}
                >
                  {loading
                    ? <span className="btn-spinner" />
                    : <><TbCircleCheck size={15} /> Confirm</>}
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 4: Success ═══ */}
          {step === 4 && (
            <div className="success-body">
              <div className="success-icon success-icon-green">
                <MdCheckCircle size={30} />
              </div>
              <div className="success-title">Withdrawal Requested!</div>
              <div className="success-desc">
                ₹ {fmt(amount)} will be credited to{" "}
                <strong>{method?.label} — {method?.value}</strong> within 1–2 business days.
              </div>
              <div className="success-ref">{ref}</div>
              <button className="success-done-btn btn-orange-full" onClick={onClose}>
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default WithdrawModal;
