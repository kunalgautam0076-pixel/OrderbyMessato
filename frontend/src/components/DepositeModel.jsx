import { useState } from "react";
import { MdCheckCircle, MdError } from "react-icons/md";
import { RiArrowLeftLine } from "react-icons/ri";
import { TbCashBanknote, TbCircleCheck } from "react-icons/tb";
import { vendorApi }  from "../utils/api";
import { fmt, genRef } from "../utils/utils";

/* ─────────────────────────────────────────────────────
   DepositModal.jsx
   2-step COD commission deposit: Amount → Confirm → Success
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
    if (!n || n <= 0) return "Enter a valid amount";
    if (n > codDue)   return `Cannot exceed COD due of ₹ ${fmt(codDue)}`;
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
      setRef(genRef("DEP"));
      setStep(3);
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

        {step < 3 && (
          <div className="modal-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className="modal-header-icon" style={{ background: "#fff7ed" }}>
                <TbCashBanknote size={18} color="#c2410c" />
              </div>
              <div>
                <div className="modal-title">Deposit COD Commission</div>
                <div className="modal-sub">
                  Due: <strong style={{ color: "#c2410c" }}>₹ {fmt(codDue)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="modal-body">

          {/* ═══ STEP 1: Amount ═══ */}
          {step === 1 && (
            <>
              {/* Explainer */}
              <div className="cod-explainer">
                <strong>What is COD Commission?</strong>
                You collected cash from customers. You keep <strong>80%</strong> as your
                earning. The remaining <strong>{wallet?.avgCommission || 10}%</strong> is
                the platform commission — deposit that amount here to clear your due balance.
              </div>

              <div className="info-rows">
                <div className="info-row">
                  <span>COD Commission Due</span>
                  <strong style={{ color: "#c2410c" }}>₹ {fmt(codDue)}</strong>
                </div>
                <div className="info-row"><span>Goes to</span><strong>Platform Admin</strong></div>
                <div className="info-row">
                  <span>After deposit</span>
                  <strong style={{ color: "#15803d" }}>COD balance clears</strong>
                </div>
              </div>

              <div className="field-label">Deposit Amount</div>
              <div className="amount-input-row" style={{ borderColor: "#fed7aa" }}>
                <div className="amount-prefix" style={{ color: "#c2410c", background: "#fff7ed" }}>₹</div>
                <input
                  className="amount-input"
                  type="number"
                  placeholder="0"
                  autoFocus
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setError(""); }}
                />
              </div>

              {codDue > 0 && (
                <div className="quick-chips">
                  {codDue >= 2 && (
                    <button
                      className={`quick-chip ${Number(amount) === Math.floor(codDue / 2) ? "active" : ""}`}
                      onClick={() => { setAmount(String(Math.floor(codDue / 2))); setError(""); }}
                    >
                      ₹ {fmt(Math.floor(codDue / 2))} (Half)
                    </button>
                  )}
                  <button
                    className={`quick-chip ${Number(amount) === codDue ? "active" : ""}`}
                    onClick={() => { setAmount(String(codDue)); setError(""); }}
                  >
                    ₹ {fmt(codDue)} (Full)
                  </button>
                </div>
              )}

              {error && <div className="field-error"><MdError size={13} /> {error}</div>}

              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={onClose}>Cancel</button>
                <button
                  className="modal-btn-confirm btn-dark"
                  onClick={goConfirm}
                  disabled={codDue <= 0}
                >
                  {codDue <= 0 ? "No COD Due" : "Review →"}
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 2: Confirm ═══ */}
          {step === 2 && (
            <>
              <div className="confirm-box">
                <div className="confirm-amount" style={{ color: "#1a1a2e" }}>
                  ₹ {fmt(amount)}
                </div>
                <div className="confirm-amount-label">COD Deposit Amount</div>
                <div className="confirm-divider" />
                <div className="confirm-row">
                  <span>From</span>
                  <strong>🔒 COD Holding</strong>
                </div>
                <div className="confirm-row">
                  <span>To</span>
                  <strong>Platform Admin</strong>
                </div>
                <div className="confirm-row" style={{ background: "#dcfce7", borderRadius: 8, padding: "10px 12px" }}>
                  <span style={{ color: "#15803d" }}>Remaining COD due</span>
                  <strong style={{ color: "#15803d" }}>
                    ₹ {fmt(Math.max(0, codDue - Number(amount)))}
                  </strong>
                </div>
              </div>

              {error && <div className="field-error"><MdError size={13} /> {error}</div>}

              <div className="modal-actions">
                <button className="modal-btn-cancel" onClick={() => setStep(1)} disabled={loading}>
                  <RiArrowLeftLine size={13} /> Back
                </button>
                <button
                  className="modal-btn-confirm btn-dark"
                  onClick={confirm}
                  disabled={loading}
                >
                  {loading
                    ? <span className="btn-spinner" />
                    : <><TbCircleCheck size={15} /> Confirm Deposit</>}
                </button>
              </div>
            </>
          )}

          {/* ═══ STEP 3: Success ═══ */}
          {step === 3 && (
            <div className="success-body">
              <div className="success-icon" style={{ background: "#dcfce7", color: "#15803d" }}>
                <MdCheckCircle size={30} />
              </div>
              <div className="success-title">COD Deposited!</div>
              <div className="success-desc">
                ₹ {fmt(amount)} has been marked as deposited to the platform admin.
                Your COD commission balance has been updated.
              </div>
              <div className="success-ref" style={{ background: "#dcfce7", color: "#15803d" }}>
                {ref}
              </div>
              <button
                className="success-done-btn"
                style={{ background: "#1a1a2e" }}
                onClick={onClose}
              >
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
