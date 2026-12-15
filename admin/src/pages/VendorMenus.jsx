import { useEffect, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import API, { API_ORIGIN } from "../services/api";
import "./VendorMenus.css";

const VendorMenus = () => {
  const { vendorId } = useParams();

  const [menus, setMenus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingMenu, setEditingMenu] = useState(null);
  const [saving, setSaving] = useState(false);

  /* =====================
     FETCH MENUS
  ===================== */
  const fetchMenus = useCallback(async () => {
    try {
      const res = await API.get(`/admin/vendors/${vendorId}/menus`);

      const formatted = (res.data || []).map((menu) => {
        let firstImage = null;

        try {
          const parsed = menu.image ? JSON.parse(menu.image) : [];
          firstImage = Array.isArray(parsed) ? parsed[0] || null : parsed;
        } catch {
          firstImage = menu.image;
        }

        return {
          ...menu,
          image: firstImage,
        };
      });

      setMenus(formatted);
    } catch (err) {
      console.error("Menu fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => {
    fetchMenus();
  }, [fetchMenus]);

  /* =====================
     MODAL BODY LOCK
  ===================== */
  useEffect(() => {
    if (editingMenu) {
      document.body.classList.add("modal-open");
    } else {
      document.body.classList.remove("modal-open");
    }

    return () => {
      document.body.classList.remove("modal-open");
    };
  }, [editingMenu]);

  /* =====================
     UPDATE FIELD
  ===================== */
  const updateEdit = (field, value) => {
    setEditingMenu((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  /* =====================
     SAVE EDIT
  ===================== */
  const saveEditedMenu = async () => {
    if (!editingMenu) return;

    try {
      setSaving(true);

      await API.put(`/menu/menus/${editingMenu.id}`, {
        name: editingMenu.name,
        description: editingMenu.description,
        price: Number(editingMenu.price),
        cuisine: editingMenu.cuisine,
        meal_type: editingMenu.meal_type,
        food_type: editingMenu.food_type,
        category: editingMenu.category,
        is_available: editingMenu.is_available,
      });

      setMenus((prev) =>
        prev.map((m) =>
          m.id === editingMenu.id ? editingMenu : m
        )
      );

      setEditingMenu(null);
      alert("Menu updated successfully ✅");

    } catch (err) {
      console.error("Menu update failed:", err);
      alert("Menu update failed ❌");
    } finally {
      setSaving(false);
    }
  };

  /* =====================
     DELETE MENU
  ===================== */
  const deleteMenu = async (id) => {
    if (!window.confirm("Delete this menu permanently?")) return;

    try {
      await API.delete(`/menu/menus/${id}`);

      setMenus((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      console.error(err);
      alert("Delete failed ❌");
    }
  };

  if (loading) return <p className="menu-loading">Loading…</p>;

  return (
    <div className="menu-page">
      <h2>Vendor Menus</h2>

      <div className="menu-grid">
        {menus.map((menu) => (
          <div className="menu-small-card" key={menu.id}>
            <img
              src={
                menu.image
                  ? menu.image.startsWith("http")
                    ? menu.image
                    : `${API_ORIGIN}${menu.image.startsWith("/") ? "" : "/"}${menu.image}`
                  : "https://via.placeholder.com/300x200?text=No+Image"
              }
              alt={menu.name}
            />

            <div className="menu-info">
              <h4>{menu.name}</h4>
              <p className="price">₹ {menu.price}</p>

              <span className="badge">{menu.cuisine}</span>

              <div className="actions">
                <button
                  className="edit-btn"
                  onClick={() => setEditingMenu({ ...menu })}
                >
                  ✏️ Edit
                </button>

                <button
                  className="delete-btn"
                  onClick={() => deleteMenu(menu.id)}
                >
                  🗑 Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ================= EDIT MODAL ================= */}
      {editingMenu && (
        <div className="edit-overlay">
          <div className="edit-modal">

            <div className="edit-image">
              <img
                src={
                  editingMenu.image
                    ? editingMenu.image.startsWith("http")
                      ? editingMenu.image
                      : `${API_ORIGIN}${editingMenu.image.startsWith("/") ? "" : "/"}${editingMenu.image}`
                    : "https://via.placeholder.com/600x300?text=No+Image"
                }
                alt={editingMenu.name}
              />
            </div>

            <div className="edit-body">
              <h3>Edit Menu</h3>

              <div className="form-group">
                <label>Menu Name</label>
                <input
                  value={editingMenu.name}
                  onChange={(e) =>
                    updateEdit("name", e.target.value)
                  }
                />
              </div>

              <div className="form-group">
                <label>Description</label>
                <textarea
                  rows="3"
                  value={editingMenu.description}
                  onChange={(e) =>
                    updateEdit("description", e.target.value)
                  }
                />
              </div>

              <div className="form-row">
                <div>
                  <label>Price (₹)</label>
                  <input
                    type="number"
                    value={editingMenu.price}
                    onChange={(e) =>
                      updateEdit("price", e.target.value)
                    }
                  />
                </div>

                <div>
                  <label>Food Type</label>
                  <select
                    value={editingMenu.food_type}
                    onChange={(e) =>
                      updateEdit("food_type", e.target.value)
                    }
                  >
                    <option>Veg</option>
                    <option>Non-Veg</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div>
                  <label>Meal Type</label>
                  <select
                    value={editingMenu.meal_type}
                    onChange={(e) =>
                      updateEdit("meal_type", e.target.value)
                    }
                  >
                    <option>Breakfast</option>
                    <option>Lunch</option>
                    <option>Dinner</option>
                  </select>
                </div>

                <div>
                  <label>Cuisine</label>
                  <select
                    value={editingMenu.cuisine}
                    onChange={(e) =>
                      updateEdit("cuisine", e.target.value)
                    }
                  >
                    <option>Indian</option>
                    <option>South Indian</option>
                    <option>Punjabi</option>
                    <option>Maharashtrian</option>
                    <option>Other</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Category</label>
                <input
                  value={editingMenu.category}
                  onChange={(e) =>
                    updateEdit("category", e.target.value)
                  }
                />
              </div>

              <label className="available-check">
                <input
                  type="checkbox"
                  checked={Boolean(editingMenu.is_available)}
                  onChange={(e) =>
                    updateEdit(
                      "is_available",
                      e.target.checked
                    )
                  }
                />
                Available
              </label>

              <div className="edit-actions">
                <button
                  className="btn-cancel"
                  onClick={() => setEditingMenu(null)}
                >
                  Cancel
                </button>

                <button
                  className="btn-save"
                  onClick={saveEditedMenu}
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default VendorMenus;