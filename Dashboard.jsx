import React, { useState, useEffect } from 'react';
import Layout from './Layout';
import { 
  TrendingUp, DollarSign, ShoppingCart, Package, Users, 
  ArrowUpRight, ArrowDownRight, Calendar, Filter,
  MoreVertical, RefreshCw, AlertCircle, CheckCircle2
} from 'lucide-react';
import { db, auth, collection, onSnapshot, query, where, doc, getDocs, orderBy, limit } from './db';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  AreaChart, Area, Cell, PieChart, Pie
} from 'recharts';

export default function Dashboard() {
  const [period, setPeriod] = useState('daily'); // daily, monthly, yearly
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const [stats, setStats] = useState({
    totalSales: 0,
    grossProfit: 0,
    totalOrders: 0,
    totalCustomers: 0,
    lowStockCount: 0
  });
  const [salesData, setSalesData] = useState([]);
  const [recentSales, setRecentSales] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const years = Array.from({length: 5}, (_, i) => new Date().getFullYear() - i);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    let startDate, endDate;
    if (period === 'daily') {
      startDate = new Date(selectedDate);
      startDate.setHours(0,0,0,0);
      endDate = new Date(selectedDate);
      endDate.setHours(23,59,59,999);
    } else if (period === 'monthly') {
      startDate = new Date(selectedYear, selectedMonth, 1);
      endDate = new Date(selectedYear, selectedMonth + 1, 0, 23, 59, 59, 999);
    } else {
      startDate = new Date(selectedYear, 0, 1);
      endDate = new Date(selectedYear, 11, 31, 23, 59, 59, 999);
    }

    const unsubSales = onSnapshot(query(collection(db, 'sales'), where('userId', '==', user.uid)), (snapshot) => {
      const allSales = snapshot.docs.map(doc => ({ ...doc.data(), date: doc.data().createdAt?.toDate ? doc.data().createdAt.toDate() : new Date() }));
      
      const filteredSales = allSales.filter(s => s.date >= startDate && s.date <= endDate);
      
      const totalRevenue = filteredSales.reduce((sum, s) => sum + s.total, 0);
      const totalProfit = filteredSales.reduce((sum, s) => sum + s.profit, 0);

      setStats(prev => ({
        ...prev,
        totalSales: totalRevenue,
        grossProfit: totalProfit,
        totalOrders: filteredSales.length
      }));

      setRecentSales(filteredSales.sort((a,b) => b.date - a.date).slice(0, 5));

      // Top Products
      const productCounts = {};
      filteredSales.forEach(s => {
        s.items.forEach(item => {
          productCounts[item.name] = (productCounts[item.name] || 0) + item.quantity;
        });
      });
      setTopProducts(Object.entries(productCounts).map(([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count).slice(0, 5));

      // Chart Data
      const chartItems = [];
      if (period === 'daily') {
        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(startDate);
          d.setDate(d.getDate() - i);
          chartItems.push({ name: days[d.getDay()], date: d.toDateString(), amount: 0 });
        }
        allSales.forEach(s => {
          const item = chartItems.find(c => c.date === s.date.toDateString());
          if (item) item.amount += s.total;
        });
      } else if (period === 'monthly') {
        for (let i = 1; i <= endDate.getDate(); i += 5) {
          chartItems.push({ name: `Day ${i}`, day: i, amount: 0 });
        }
        filteredSales.forEach(s => {
          const item = chartItems.find(c => s.date.getDate() >= c.day && s.date.getDate() < c.day + 5);
          if (item) item.amount += s.total;
        });
      } else {
        months.forEach((m, i) => {
          chartItems.push({ name: m.slice(0, 3), month: i, amount: 0 });
        });
        filteredSales.forEach(s => {
          const item = chartItems.find(c => c.month === s.date.getMonth());
          if (item) item.amount += s.total;
        });
      }
      setSalesData(chartItems);
    });

    const unsubProducts = onSnapshot(query(collection(db, 'products'), where('userId', '==', user.uid)), (snapshot) => {
      const products = snapshot.docs.map(doc => doc.data());
      const low = products.filter(p => p.stock > 0 && p.stock <= p.minStock);
      const out = products.filter(p => p.stock <= 0);
      setStats(prev => ({ ...prev, lowStockCount: low.length + out.length }));
    });

    const unsubCustomers = onSnapshot(query(collection(db, 'customers'), where('userId', '==', user.uid)), (snapshot) => {
      setStats(prev => ({ ...prev, totalCustomers: snapshot.size }));
      setLoading(false);
    });

    return () => { unsubSales(); unsubProducts(); unsubCustomers(); };
  }, [period, selectedDate, selectedMonth, selectedYear]);

  return (
    <Layout>
      <div style={{ padding: '2rem', flex: 1, overflowY: 'auto', backgroundColor: 'var(--bg-main)' }} className="no-scrollbar">
        
        {/* Header with Selectors */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2.5rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.8rem', fontWeight: '800', letterSpacing: '-0.5px' }}>Business Dashboard</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.4rem' }}>
              Showing data for {period === 'daily' ? selectedDate : period === 'monthly' ? `${months[selectedMonth]} ${selectedYear}` : selectedYear}
            </p>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.8rem' }}>
            <div className="glass-panel" style={{ display: 'flex', padding: '0.3rem', borderRadius: '12px' }}>
              {['Daily', 'Monthly', 'Yearly'].map(t => (
                <button 
                  key={t}
                  onClick={() => setPeriod(t.toLowerCase())}
                  style={{ 
                    padding: '0.6rem 1.2rem', border: 'none', borderRadius: '10px', fontSize: '0.85rem', cursor: 'pointer', fontWeight: '600',
                    backgroundColor: period === t.toLowerCase() ? '#1a1a1a' : 'transparent',
                    color: period === t.toLowerCase() ? 'white' : 'var(--text-muted)',
                    transition: '0.2s'
                  }}
                >
                  {t}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {period === 'daily' && <input type="date" className="input-field" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} />}
              {period === 'monthly' && (
                <>
                  <select className="input-field" value={selectedMonth} onChange={e => setSelectedMonth(parseInt(e.target.value))}>
                    {months.map((m, i) => <option key={m} value={i}>{m}</option>)}
                  </select>
                  <select className="input-field" value={selectedYear} onChange={e => setSelectedYear(parseInt(e.target.value))}>
                    {years.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </>
              )}
              {period === 'yearly' && (
                <select className="input-field" value={selectedYear} onChange={e => setSelectedYear(parseInt(e.target.value))}>
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Stats Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: '1.5rem' }}>
          
          <div className="glass-panel" style={{ gridColumn: 'span 7', backgroundColor: '#1a1a1a', color: 'white', padding: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', opacity: 0.8 }}>Total Revenue</h3>
                <div style={{ fontSize: '3rem', fontWeight: '800', margin: '0.5rem 0' }}>PKR {stats.totalSales.toLocaleString()}</div>
              </div>
              <div style={{ backgroundColor: '#2a2a2a', padding: '0.8rem', borderRadius: '16px' }}><TrendingUp color="var(--primary)" /></div>
            </div>
            
            <div style={{ height: '220px', marginTop: '1.5rem' }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesData}>
                  <defs>
                    <linearGradient id="dashSales" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="var(--primary)" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="name" hide />
                  <Tooltip contentStyle={{backgroundColor: '#1a1a1a', border: 'none', borderRadius: '12px'}} />
                  <Area type="monotone" dataKey="amount" stroke="var(--primary)" fill="url(#dashSales)" strokeWidth={4} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div style={{ gridColumn: 'span 5', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderLeft: '5px solid var(--primary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <Users size={24} color="var(--primary)" />
                <div style={{ fontWeight: 'bold' }}>VIP Customers</div>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '800' }}>{stats.totalCustomers}</div>
            </div>

            <div className="glass-panel" style={{ padding: '2rem', backgroundColor: 'var(--primary)', color: '#1a1a1a', flex: 1, position: 'relative', overflow: 'hidden' }}>
              <div style={{ fontSize: '1rem', fontWeight: '600', opacity: 0.7 }}>Gross Profit</div>
              <div style={{ fontSize: '2.5rem', fontWeight: '900', margin: '0.5rem 0' }}>PKR {stats.grossProfit.toLocaleString()}</div>
              <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.8 }}>Total earnings for selected period</p>
            </div>
          </div>

          <div className="glass-panel" style={{ gridColumn: 'span 4', padding: '1.5rem', borderBottom: '4px solid var(--info)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Low Stock</div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{stats.lowStockCount} Items</div>
          </div>

          <div className="glass-panel" style={{ gridColumn: 'span 4', padding: '1.5rem', borderBottom: '4px solid #a855f7' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Top Products</div>
            {topProducts.slice(0, 3).map(p => (
              <div key={p.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginTop: '0.5rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>{p.name}</span>
                <span style={{ fontWeight: 'bold' }}>{p.count} qty</span>
              </div>
            ))}
          </div>

          <div className="glass-panel" style={{ gridColumn: 'span 4', padding: '1.5rem', borderBottom: '4px solid var(--success)' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Total Orders</div>
            <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{stats.totalOrders} Sales</div>
          </div>

        </div>
      </div>
    </Layout>
  );
}
