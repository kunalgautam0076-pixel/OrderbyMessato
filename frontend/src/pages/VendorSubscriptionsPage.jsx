

import "./VendorSubscriptionsPage.css";

const VendorSubscriptionsPage = () => {
  return (
    <div className="vendor-section">
      <h2>Active Subscriptions</h2>

      <div className="info-card">
        <p><strong>Customer:</strong> Amit Verma</p>
        <p><strong>Plan:</strong> Monthly Lunch</p>
        <p><strong>Status:</strong> Active</p>
      </div>

      <div className="info-card">
        <p><strong>Customer:</strong> Sneha Patil</p>
        <p><strong>Plan:</strong> Weekly Dinner</p>
        <p><strong>Status:</strong> Paused</p>
      </div>
    </div>
  );
};

export default VendorSubscriptionsPage;
