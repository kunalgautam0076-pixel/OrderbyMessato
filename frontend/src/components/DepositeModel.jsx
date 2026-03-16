import { useState } from "react";
import { MdCheckCircle, MdError } from "react-icons/md";
import { RiArrowLeftLine } from "react-icons/ri";
import { TbCashBanknote, TbCircleCheck } from "react-icons/tb";
import { vendorApi } from "../utils/api";
import { fmt, genRef } from "../utils/utils";

/* ─────────────────────────────────────────────────────
   DepositeModel.jsx  —  COD Commission Deposit Modal
   3 steps: Amount → Confirm → Success
───────────────────────────────────────────────────── */

const DepositModal = ({ wallet, onClose, onSuccess }) => {
  const [step,    setStep]    = useState(1);
  const [amount,  setAmount]  = useState("");
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");
  const [ref,     setRef]     = useState("");

  const codDue = Number(wallet?.codCommissionDue || 0);

  const validate = () => {
    const n = Number(amount);
    if (!n || n <= 0)  return "Enter a valid amount";
    if (n > codDue)    return `Cannot exceed COD due of ₹ ${fmt(codDue)}`;
    return "";
  };

  const goConfirm = () => {
    const e = validate();
    if (e) { setError(e); return; }
    setError("");
    setStep(2);
  };

  const confirm = async () => {
    setLoading(true);
    setError("");
    try {
      await vendorApi.depositCod(Number(amount));
      setRef(genRef ? genRef("DEP") : `DEP-${Date.now().toString().slice(-8)}`);
      setStep(3);
      onSuccess(Number(amount));
    } catch (e) {
      setError(e.message || "Deposit failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const remaining = Math.max(0, codDue - Number(amount));

  return (
    <div className="dm-overlay" onClick={onClose}>
      <div className="dm-sheet" onClick={(e) => e.stopPropagation()}>

        {/* Handle bar */}
        <div className="dm-handle" />

        {/* Header — hidden on success */}
        {step < 3 && (
          <div className="dm-header">
            <div className="dm-header-icon">
              <TbCashBanknote size={20} color="#d97706" />
            </div>
            <div>
              <div className="dm-title">Deposit COD Commission</div>
              <div className="dm-sub">
                Due: <strong style={{ color: "#d97706" }}>₹ {fmt(codDue)}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Step indicator */}
        {step < 3 && (
          <div className="dm-steps">
            {["Amount", "Confirm", "Done"].map((s, i) => (
              <div key={s} className="dm-step-item">
                <div className={`dm-step-dot ${step === i + 1 ? "active" : step > i + 1 ? "done" : ""}`}>
                  {step > i + 1 ? "✓" : i + 1}
                </div>
                <span className={`dm-step-label ${step === i + 1 ? "active" : ""}`}>{s}</span>
              </div>
            ))}
            <div className="dm-step-line" />
          </div>
        )}

        <div className="dm-body">

          {/* ═══ STEP 1: Amount ═══ */}
          {step === 1 && (
            <>
              {/* Info box */}
              <div className="dm-info-box">
                <TbCashBanknote size={15} color="#d97706" />
                <span>
                  You collected cash from customers. Deposit the platform's{" "}
                  <strong>{wallet?.commissionPct || 10}% commission</strong> to clear your due balance.
                </span>
              </div>

              {/* Due summary row */}
              <div className="dm-summary">
                <div className="dm-summary-row">
                  <span>COD Commission Due</span>
                  <strong style={{ color: "#d97706" }}>₹ {fmt(codDue)}</strong>
                </div>
                <div className="dm-summary-row">
                  <span>Goes to</span>
                  <strong>Platform Admin</strong>
                </div>
                <div className="dm-summary-row">
                  <span>After deposit</span>
                  <strong style={{ color: "#059669" }}>COD balance clears</strong>
                </div>
              </div>

              {/* Amount input */}
              <div className="dm-field-label">Deposit Amount</div>
              <div className={`dm-amount-row ${error ? "has-error" : ""}`}>
                <div className="dm-amount-prefix">₹</div>
                <input
                  className="dm-amount-input"
                  type="number"
                  placeholder="0"
                  autoFocus
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && goConfirm()}
                />
              </div>

              {/* Quick chips */}
              {codDue > 0 && (
                <div className="dm-chips">
                  {codDue >= 2 && (
                    <button
                      className={`dm-chip ${Number(amount) === Math.floor(codDue / 2) ? "active" : ""}`}
                      onClick={() => { setAmount(String(Math.floor(codDue / 2))); setError(""); }}
                    >
                      ₹ {fmt(Math.floor(codDue / 2))} · Half
                    </button>
                  )}
                  <button
                    className={`dm-chip ${Number(amount) === codDue ? "active" : ""}`}
                    onClick={() => { setAmount(String(codDue)); setError(""); }}
                  >
                    ₹ {fmt(codDue)} · Full
                  </button>
                </div>
              )}

              {error && (
                <div className="dm-error">
                  <MdError size={13} /> {error}
                </div>
              )}

              <div className="dm-actions">
                <button className="dm-btn-cancel" onClick={onClose}>Cancel</button>
                <button
                  className="dm-btn-primary"
                  onClick={goConfirm}
                  disabled={codDue <= 0 || !amount}
                >
                  {codDue <= 0 ? "No COD Due" : "Review →"}
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 2: Confirm ═══ */}
          {step === 2 && (
            <>
              <div className="dm-confirm-card">
                <div className="dm-confirm-amount">₹ {fmt(amount)}</div>
                <div className="dm-confirm-label">COD Commission Deposit</div>

                <div className="dm-confirm-divider" />

                <div className="dm-confirm-row">
                  <span>From</span>
                  <strong>🔒 Your COD Holding</strong>
                </div>
                <div className="dm-confirm-row">
                  <span>To</span>
                  <strong>Platform Admin</strong>
                </div>
                <div className="dm-confirm-row dm-confirm-row-highlight">
                  <span>Remaining COD due after</span>
                  <strong style={{ color: remaining === 0 ? "#059669" : "#d97706" }}>
                    ₹ {fmt(remaining)}
                    {remaining === 0 && " ✓ Cleared"}
                  </strong>
                </div>
              </div>

              {error && (
                <div className="dm-error">
                  <MdError size={13} /> {error}
                </div>
              )}

              <div className="dm-actions">
                <button className="dm-btn-cancel" onClick={() => setStep(1)} disabled={loading}>
                  <RiArrowLeftLine size={13} /> Back
                </button>
                <button className="dm-btn-primary" onClick={confirm} disabled={loading}>
                  {loading
                    ? <span className="dm-spinner" />
                    : <><TbCircleCheck size={15} /> Confirm Deposit</>}
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 3: Success ═══ */}
          {step === 3 && (
            <div className="dm-success">
              <div className="dm-success-ring">
                <MdCheckCircle size={36} color="#059669" />
              </div>
              <div className="dm-success-title">Deposited!</div>
              <div className="dm-success-desc">
                ₹ {fmt(amount)} has been marked as deposited to the platform admin.
                Your COD commission balance has been updated.
              </div>
              <div className="dm-success-ref">{ref}</div>
              <button className="dm-btn-done" onClick={onClose}>
                Done
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default DepositModal;
