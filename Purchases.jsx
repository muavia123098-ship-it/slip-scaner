import React, { useState, useEffect } from 'react';
import Layout from './Layout';
import { 
  ShoppingBag, Plus, Search, Filter, Calendar, 
  Truck, Package, DollarSign, X, CheckCircle2 
} from 'lucide-react';
import { db, auth, collection, addDoc, onSnapshot, query, where, serverTimestamp, updateDoc, doc, increment, orderBy } from './db';

export default function Purchases() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    supplierId: '',
    productId: '',
    quantity: '',
    costPrice: '',
    date: new Date().toISOString().split('T')[0]
  });

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSupplier, setFilterSupplier] = useState('All');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    // Fetch Purchases
    const qPurch = query(collection(db, 'purchases'), where('userId', '==', user.uid));
    const unsubPurch = onSnapshot(qPurch, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Sort in memory to avoid index requirements
      setPurchases(data.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    });

    // Fetch Suppliers
    const qSupp = query(collection(db, 'suppliers'), where('userId', '==', user.uid));
    const unsubSupp = onSnapshot(qSupp, (snapshot) => {
      setSuppliers(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Fetch Products
    const qProd = query(collection(db, 'products'), where('userId', '==', user.uid));
    const unsubProd = onSnapshot(qProd, (snapshot) => {
      setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => { unsubPurch(); unsubSupp(); unsubProd(); };
  }, []);

  const handleAddPurchase = async (e) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !formData.supplierId || !formData.productId) return;

    setIsLoading(true);
    try {
      const qty = parseInt(formData.quantity);
      const cost = parseFloat(formData.costPrice);
      const totalCost = qty * cost;

      const selectedSupplier = suppliers.find(s => s.id === formData.supplierId);
      const selectedProduct = products.find(p => p.id === formData.productId);

      // 1. Record Purchase
      await addDoc(collection(db, 'purchases'), {
        ...formData,
        quantity: qty,
        costPrice: cost,
        totalCost,
        supplierName: selectedSupplier.name,
        productName: selectedProduct.name,
        userId: user.uid,
        createdAt: serverTimestamp()
      });

      // 2. Automation: Increase Product Stock
      await updateDoc(doc(db, 'products', formData.productId), {
        stock: increment(qty),
        costPrice: cost // Update cost price to latest purchase price
      });

      // 3. Automation: Update Supplier Balance
      await updateDoc(doc(db, 'suppliers', formData.supplierId), {
        balance: increment(totalCost)
      });

      setIsModalOpen(false);
      setFormData({ supplierId: '', productId: '', quantity: '', costPrice: '', date: new Date().toISOString().split('T')[0] });
    } catch (err) {
      console.error(err);
      alert("Error recording purchase");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredPurchases = purchases.filter(p => {
    const matchesSearch = p.productName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          p.supplierName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSupplier = filterSupplier === 'All' || p.supplierId === filterSupplier;
    return matchesSearch && matchesSupplier;
  });

  return (
    <Layout>
      <div style={{ padding: '2rem', flex: 1, overflowY: 'auto' }}>
        
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.8rem', fontWeight: '800' }}>Stock Purchases</h1>
            <p style={{ color: 'var(--text-muted)', marginTop: '0.3rem' }}>Log new stock arrivals from your suppliers.</p>
          </div>
          <button className="btn-primary" onClick={() => setIsModalOpen(true)}>
            <Plus size={20} /> Add New Purchase
          </button>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={18} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              placeholder="Search purchases by product or supplier..." 
              className="input-field" 
              style={{ width: '100%', paddingLeft: '2.8rem', borderRadius: '12px' }}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <select className="input-field" style={{ width: '200px', borderRadius: '12px' }} value={filterSupplier} onChange={e => setFilterSupplier(e.target.value)}>
            <option value="All">All Suppliers</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        {/* Purchase History List */}
        <div className="glass-panel" style={{ padding: '1rem', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                <th style={{ padding: '1rem' }}>DATE</th>
                <th style={{ padding: '1rem' }}>PRODUCT</th>
                <th style={{ padding: '1rem' }}>SUPPLIER</th>
                <th style={{ padding: '1rem' }}>QUANTITY</th>
                <th style={{ padding: '1rem' }}>COST PRICE</th>
                <th style={{ padding: '1rem' }}>TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {filteredPurchases.map(p => (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '0.9rem' }}>
                  <td style={{ padding: '1.2rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Calendar size={14} color="var(--text-muted)" /> {p.date}
                    </div>
                  </td>
                  <td style={{ padding: '1.2rem 1rem' }}>
                    <div style={{ fontWeight: 'bold' }}>{p.productName}</div>
                  </td>
                  <td style={{ padding: '1.2rem 1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Truck size={14} color="var(--primary)" /> {p.supplierName}
                    </div>
                  </td>
                  <td style={{ padding: '1.2rem 1rem' }}>
                    <span style={{ backgroundColor: 'var(--bg-main)', padding: '0.3rem 0.6rem', borderRadius: '6px', fontWeight: 'bold' }}>
                      +{p.quantity}
                    </span>
                  </td>
                  <td style={{ padding: '1.2rem 1rem' }}>PKR {p.costPrice}</td>
                  <td style={{ padding: '1.2rem 1rem', fontWeight: 'bold', color: 'var(--primary)' }}>PKR {p.totalCost}</td>
                </tr>
              ))}
              {filteredPurchases.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>No purchase history found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Add Purchase Modal */}
        {isModalOpen && (
          <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
            <div className="glass-panel" style={{ width: '500px', padding: '2.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2rem' }}>
                <h2 style={{ margin: 0 }}>Log New Purchase</h2>
                <X onClick={() => setIsModalOpen(false)} style={{ cursor: 'pointer' }} />
              </div>

              <form onSubmit={handleAddPurchase} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '0.5rem' }}>Select Supplier</label>
                  <select required className="input-field w-full" value={formData.supplierId} onChange={e => setFormData({...formData, supplierId: e.target.value})}>
                    <option value="">Choose Supplier</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '0.5rem' }}>Select Product</label>
                  <select required className="input-field w-full" value={formData.productId} onChange={e => setFormData({...formData, productId: e.target.value})}>
                    <option value="">Choose Product</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.2rem' }}>
                  <div>
                    <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '0.5rem' }}>Quantity</label>
                    <input required type="number" className="input-field w-full" value={formData.quantity} onChange={e => setFormData({...formData, quantity: e.target.value})} placeholder="0" />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '0.5rem' }}>Unit Cost (PKR)</label>
                    <input required type="number" className="input-field w-full" value={formData.costPrice} onChange={e => setFormData({...formData, costPrice: e.target.value})} placeholder="0" />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', display: 'block', marginBottom: '0.5rem' }}>Purchase Date</label>
                  <input required type="date" className="input-field w-full" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} />
                </div>

                <div style={{ backgroundColor: 'var(--bg-main)', padding: '1rem', borderRadius: '10px', marginTop: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', fontWeight: 'bold' }}>
                    <span>Total Cost:</span>
                    <span style={{ color: 'var(--primary)' }}>PKR {(formData.quantity * formData.costPrice) || 0}</span>
                  </div>
                </div>

                <button type="submit" disabled={isLoading} className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '1rem', marginTop: '1rem' }}>
                  {isLoading ? 'Processing...' : 'Complete Purchase'}
                </button>
              </form>
            </div>
          </div>
        )}

      </div>
    </Layout>
  );
}
