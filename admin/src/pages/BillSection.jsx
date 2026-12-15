import API from "../services/api";

const BillSection = ({ order }) => {
  const sendBill = async (orderId) => {
    await API.post(`/admin/bills/generate/${orderId}`);
    alert("Bill generated");
  };

  if (!order?.id) return null;

  return (
    <button onClick={() => sendBill(order.id)}>
      Send Bill on WhatsApp
    </button>
  );
};

export default BillSection;
