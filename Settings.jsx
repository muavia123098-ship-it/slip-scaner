import React, { useState, useEffect } from 'react';
import Layout from './Layout';
import { 
  Settings as SettingsIcon, Building, Image as ImageIcon, 
  Coins, FileText, Database, Download, Upload, 
  Save, Trash2, ShieldCheck, RefreshCw
} from 'lucide-react';
import { db, auth, doc, getDoc, setDoc, updateDoc, collection, getDocs, writeBatch, query, where } from './db';

export default function Settings() {
  const [settings, setSettings] = useState({
    businessName: 'Abu Asim Perfumery',
    currency: 'PKR',
    invoiceNote: 'Thank you for shopping with us!',
    lowStockThreshold: 5
  });
  const [isLoading, setIsLoading] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);

  useEffect(() => {
    const fetchSettings = async () => {
      const user = auth.currentUser;
      if (!user) return;
      const docRef = doc(db, 'settings', user.uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) setSettings(docSnap.data());
    };
    fetchSettings();
  }, []);

  const handleSave = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setIsLoading(true);
    try {
      await setDoc(doc(db, 'settings', user.uid), settings);
      alert("Settings saved successfully!");
    } catch (err) { console.error(err); alert("Error saving settings"); }
    finally { setIsLoading(false); }
  };

  const handleBackup = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBackupLoading(true);
    try {
      const collections = ['products', 'customers', 'sales', 'purchases', 'expenses', 'suppliers', 'employees'];
      const backupData = {};

      for (const coll of collections) {
        const q = query(collection(db, coll), where('userId', '==', user.uid));
        const snap = await getDocs(q);
        backupData[coll] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      }

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `AbuAsim_Backup_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
    } catch (err) { console.error(err); alert("Backup failed"); }
    finally { setBackupLoading(false); }
  };

  const handleRestore = async (e) => {
    const file = e.target.files[0];
    if (!file || !window.confirm("WARNING: This will overwrite existing data. Proceed?")) return;
    
    setIsLoading(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = JSON.parse(event.target.result);
        const user = auth.currentUser;
        const batch = writeBatch(db);

        for (const coll in data) {
          data[coll].forEach(item => {
            const { id, ...docData } = item;
            const docRef = doc(db, coll, id);
            batch.set(docRef, { ...docData, userId: user.uid });
          });
        }

        await batch.commit();
        alert("Data restored successfully! Please refresh the page.");
        window.location.reload();
      } catch (err) { console.error(err); alert("Restore failed. Invalid file format."); }
      finally { setIsLoading(false); }
    };
    reader.readAsText(file);
  };

  return (
    <Layout>
      <div style={{ padding: '2rem', maxWidth: '1000px', margin: '0 auto' }}>
        
        <div style={{ marginBottom: '2.5rem' }}>
          <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: '800' }}>System Settings</h1>
          <p style={{ color: 'var(--text-muted)' }}>Configure your business profile and data preferences.</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '2rem' }}>
          
          {/* General Settings */}
          <div className="glass-panel" style={{ padding: '2rem' }}>
            <h3 style={{ margin: '0 0 1.5rem 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}><Building size={20} color="var(--primary)" /> Business Profile</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.5rem' }}>Business Name</label>
                <input className="input-field w-full" value={settings.businessName} onChange={e => setSettings({...settings, businessName: e.target.value})} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.5rem' }}>Currency Symbol</label>
                  <input className="input-field w-full" value={settings.currency} onChange={e => setSettings({...settings, currency: e.target.value})} />
                </div>
                <div>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.5rem' }}>Low Stock Alert Threshold</label>
                  <input type="number" className="input-field w-full" value={settings.lowStockThreshold} onChange={e => setSettings({...settings, lowStockThreshold: parseInt(e.target.value)})} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.5rem' }}>Invoice Footer Note</label>
                <textarea className="input-field w-full" rows="3" style={{ height: 'auto', padding: '1rem' }} value={settings.invoiceNote} onChange={e => setSettings({...settings, invoiceNote: e.target.value})} />
              </div>

              <button disabled={isLoading} onClick={handleSave} className="btn-primary" style={{ marginTop: '1rem', justifyContent: 'center', padding: '1rem' }}>
                <Save size={18} /> {isLoading ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>

          {/* Data Management */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div className="glass-panel" style={{ padding: '2rem' }}>
              <h3 style={{ margin: '0 0 1.5rem 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}><Database size={20} color="var(--success)" /> Data Backup</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>Download a full backup of your business data as a JSON file.</p>
              <button disabled={backupLoading} onClick={handleBackup} className="btn-primary" style={{ width: '100%', justifyContent: 'center', backgroundColor: 'var(--bg-main)', border: '1px solid var(--border-color)', color: 'var(--text-main)' }}>
                <Download size={18} /> {backupLoading ? 'Generating...' : 'Export Backup'}
              </button>
            </div>

            <div className="glass-panel" style={{ padding: '2rem', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
              <h3 style={{ margin: '0 0 1.5rem 0', display: 'flex', alignItems: 'center', gap: '0.6rem' }}><RefreshCw size={20} color="var(--danger)" /> Restore System</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>Upload a previous backup file to restore your system data.</p>
              <label className="btn-primary" style={{ width: '100%', justifyContent: 'center', cursor: 'pointer', backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', border: '1px solid var(--danger)' }}>
                <Upload size={18} /> {isLoading ? 'Restoring...' : 'Upload & Restore'}
                <input type="file" hidden accept=".json" onChange={handleRestore} />
              </label>
            </div>

            <div className="glass-panel" style={{ padding: '1.5rem', backgroundColor: 'rgba(212, 175, 55, 0.05)', border: '1px solid rgba(212, 175, 55, 0.2)' }}>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <ShieldCheck size={24} color="var(--primary)" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 'bold', fontSize: '0.9rem', marginBottom: '0.2rem' }}>Security Note</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Your data is stored locally on this device. Use Export Backup to keep your data safe.</div>
                </div>
              </div>
            </div>
          </div>

        </div>

      </div>
    </Layout>
  );
}
