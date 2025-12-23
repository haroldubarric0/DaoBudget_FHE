import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-src';

interface BudgetData {
  id: number;
  name: string;
  budgetId: string;
  category: string;
  year: number;
  amount: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

interface BudgetStat {
  totalProposals: number;
  totalBudget: number;
  avgAmount: number;
  verifiedCount: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [budgets, setBudgets] = useState<BudgetData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingBudget, setCreatingBudget] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newBudgetData, setNewBudgetData] = useState({ 
    name: "", 
    category: "R&D", 
    year: 2024, 
    amount: "" 
  });
  const [selectedBudget, setSelectedBudget] = useState<BudgetData | null>(null);
  const [decryptedAmount, setDecryptedAmount] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState<BudgetStat>({
    totalProposals: 0,
    totalBudget: 0,
    avgAmount: 0,
    verifiedCount: 0
  });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  const categories = ["R&D", "Marketing", "Operations", "Security", "Infrastructure", "Governance"];

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Load data failed:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setBudgets([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const budgetsList: BudgetData[] = [];
      let totalBudget = 0;
      let verifiedCount = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const decryptedVal = Number(businessData.decryptedValue) || 0;
          
          if (businessData.isVerified) {
            totalBudget += decryptedVal;
            verifiedCount++;
          }
          
          budgetsList.push({
            id: parseInt(businessId.replace('budget-', '')) || Date.now(),
            name: businessData.name,
            budgetId: businessId,
            category: categories[Math.min(5, businessData.publicValue1)] || "General",
            year: 2024 + (businessData.publicValue2 % 3),
            amount: businessData.isVerified ? decryptedVal.toString() : "🔒 Encrypted",
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: decryptedVal
          });
        } catch (e) {
          console.error('Error loading data:', e);
        }
      }
      
      setBudgets(budgetsList);
      setStats({
        totalProposals: budgetsList.length,
        totalBudget: totalBudget,
        avgAmount: budgetsList.length > 0 ? totalBudget / budgetsList.length : 0,
        verifiedCount: verifiedCount
      });
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setBudgets([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create budgets" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createBudget = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not ready" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingBudget(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating budget with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Contract error");
      
      const amountValue = parseInt(newBudgetData.amount) || 0;
      const categoryIndex = categories.indexOf(newBudgetData.category);
      const businessId = `budget-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, amountValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newBudgetData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        categoryIndex,
        newBudgetData.year - 2024,
        "DAO Budget Proposal"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming..." });
      await tx.wait();
      
      addUserHistory(`Created budget: ${newBudgetData.name}`);
      setTransactionStatus({ visible: true, status: "success", message: "Budget created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewBudgetData({ name: "", category: "R&D", year: 2024, amount: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingBudget(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not ready" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        addUserHistory(`Verified budget: ${businessData.name}`);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      addUserHistory(`Decrypted budget: ${businessData.name}`);
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvail = await contract.isAvailable();
      if (isAvail) {
        addUserHistory("Checked contract availability");
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredBudgets = budgets.filter(budget => 
    budget.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    budget.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalPages = Math.ceil(filteredBudgets.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const currentBudgets = filteredBudgets.slice(startIndex, startIndex + itemsPerPage);

  const addUserHistory = (action: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setUserHistory(prev => [`[${timestamp}] ${action}`, ...prev.slice(0, 9)]);
  };

  const renderFHEFlow = () => {
    return (
      <div className="fhe-flow">
        <div className="flow-step">
          <div className="step-icon">1</div>
          <div className="step-content">
            <h4>Encrypt Integer</h4>
            <p>Budget amounts encrypted with FHE</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">2</div>
          <div className="step-content">
            <h4>Store On-chain</h4>
            <p>Encrypted data stored publicly</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">3</div>
          <div className="step-content">
            <h4>Decrypt Offline</h4>
            <p>Client-side decryption with FHE</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">4</div>
          <div className="step-content">
            <h4>Verify</h4>
            <p>On-chain verification of decryption</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Loading FHE Budget System...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Budget</h1>
          <p>Confidential DAO Budgeting</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability} 
            className="check-btn neon-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn neon-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM init..." : ""}
          >
            + New Budget
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE operations
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal metal-modal">
            <div className="modal-header">
              <h2>Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Connect Your Wallet</h3>
              <p>To use FHE features:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Connect using button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM initializes automatically</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="dashboard-panels">
          <div className="panel metal-panel">
            <h3>Total Proposals</h3>
            <div className="stat-value">{stats.totalProposals}</div>
            <div className="stat-trend">FHE Protected</div>
          </div>
          
          <div className="panel metal-panel">
            <h3>Verified Budgets</h3>
            <div className="stat-value">{stats.verifiedCount}</div>
            <div className="stat-trend">On-chain Verified</div>
          </div>
          
          <div className="panel metal-panel">
            <h3>Total Budget</h3>
            <div className="stat-value">{stats.totalBudget}</div>
            <div className="stat-trend">FHE Encrypted</div>
          </div>
          
          <div className="panel metal-panel">
            <h3>Average</h3>
            <div className="stat-value">{stats.avgAmount.toFixed(0)}</div>
            <div className="stat-trend">Per Proposal</div>
          </div>
        </div>
        
        <div className="fhe-section metal-panel">
          <h3>FHE Encryption Flow</h3>
          {renderFHEFlow()}
        </div>
        
        <div className="content-grid">
          <div className="main-panel metal-panel">
            <div className="panel-header">
              <h2>Budget Proposals</h2>
              <div className="header-controls">
                <div className="search-box">
                  <input 
                    type="text" 
                    placeholder="Search budgets..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <button 
                  onClick={loadData} 
                  className="refresh-btn neon-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "..." : "Refresh"}
                </button>
              </div>
            </div>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only</h4>
                  <p>Connect wallet for FHE operations</p>
                </div>
              </div>
            )}
            
            <div className="budgets-table">
              <div className="table-header">
                <div className="table-cell">Name</div>
                <div className="table-cell">Category</div>
                <div className="table-cell">Year</div>
                <div className="table-cell">Amount</div>
                <div className="table-cell">Status</div>
                <div className="table-cell">Actions</div>
              </div>
              
              {currentBudgets.length === 0 ? (
                <div className="no-data">
                  <p>No budget proposals</p>
                  <button 
                    className="create-btn neon-btn"
                    onClick={handleCreateClick}
                  >
                    Create First Budget
                  </button>
                </div>
              ) : (
                currentBudgets.map((budget) => (
                  <div 
                    className={`table-row ${selectedBudget?.id === budget.id ? "selected" : ""}`} 
                    key={budget.id}
                    onClick={() => setSelectedBudget(budget)}
                  >
                    <div className="table-cell">{budget.name}</div>
                    <div className="table-cell">
                      <span className="category-tag">{budget.category}</span>
                    </div>
                    <div className="table-cell">{budget.year}</div>
                    <div className="table-cell amount-cell">
                      {budget.amount}
                      {budget.isVerified && <span className="verified-badge">✓</span>}
                    </div>
                    <div className="table-cell">
                      <span className={`status ${budget.isVerified ? "verified" : "encrypted"}`}>
                        {budget.isVerified ? "Verified" : "Encrypted"}
                      </span>
                    </div>
                    <div className="table-cell">
                      {!budget.isVerified && isConnected && (
                        <button 
                          className="decrypt-btn neon-btn small"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDecryptClick(budget.budgetId).then(value => {
                              if (value !== null) {
                                setDecryptedAmount(value);
                              }
                            });
                          }}
                          disabled={isDecrypting || fheIsDecrypting}
                        >
                          {isDecrypting ? "..." : "Decrypt"}
                        </button>
                      )}
                      {budget.isVerified && (
                        <span className="verified-text">Verified</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
            
            {totalPages > 1 && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="page-btn"
                >
                  Previous
                </button>
                <span className="page-info">Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="page-btn"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          
          <div className="side-panel metal-panel">
            <h3>User History</h3>
            <div className="history-list">
              {userHistory.length === 0 ? (
                <div className="empty-history">No recent activity</div>
              ) : (
                userHistory.map((entry, index) => (
                  <div className="history-item" key={index}>
                    {entry}
                  </div>
                ))
              )}
            </div>
            
            <div className="chart-section">
              <h3>Budget Distribution</h3>
              <div className="chart-container">
                {categories.map((category, index) => {
                  const count = budgets.filter(b => b.category === category).length;
                  const percentage = budgets.length > 0 ? (count / budgets.length) * 100 : 0;
                  return (
                    <div className="chart-row" key={category}>
                      <div className="chart-label">{category}</div>
                      <div className="chart-bar">
                        <div 
                          className="bar-fill"
                          style={{ width: `${percentage}%` }}
                        >
                          <span className="bar-value">{count}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal metal-modal">
            <div className="modal-header">
              <h2>New Budget Proposal</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption</strong>
                <p>Budget amount encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Proposal Name *</label>
                <input 
                  type="text" 
                  value={newBudgetData.name} 
                  onChange={(e) => setNewBudgetData({...newBudgetData, name: e.target.value})} 
                  placeholder="Enter name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Category *</label>
                <select 
                  value={newBudgetData.category}
                  onChange={(e) => setNewBudgetData({...newBudgetData, category: e.target.value})}
                >
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              
              <div className="form-row">
                <div className="form-group">
                  <label>Year *</label>
                  <input 
                    type="number" 
                    min="2024" 
                    max="2030" 
                    value={newBudgetData.year} 
                    onChange={(e) => setNewBudgetData({...newBudgetData, year: parseInt(e.target.value) || 2024})} 
                  />
                </div>
                
                <div className="form-group">
                  <label>Amount (Integer) *</label>
                  <input 
                    type="number" 
                    value={newBudgetData.amount} 
                    onChange={(e) => setNewBudgetData({...newBudgetData, amount: e.target.value})} 
                    placeholder="0" 
                    min="0"
                  />
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createBudget} 
                disabled={creatingBudget || isEncrypting || !newBudgetData.name || !newBudgetData.amount} 
                className="submit-btn neon-btn"
              >
                {creatingBudget || isEncrypting ? "Encrypting..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedBudget && (
        <div className="modal-overlay">
          <div className="detail-modal metal-modal">
            <div className="modal-header">
              <h2>Budget Details</h2>
              <button onClick={() => {
                setSelectedBudget(null);
                setDecryptedAmount(null);
              }} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-info">
                <div className="info-row">
                  <span>Name:</span>
                  <strong>{selectedBudget.name}</strong>
                </div>
                <div className="info-row">
                  <span>Category:</span>
                  <strong>{selectedBudget.category}</strong>
                </div>
                <div className="info-row">
                  <span>Year:</span>
                  <strong>{selectedBudget.year}</strong>
                </div>
                <div className="info-row">
                  <span>Creator:</span>
                  <strong>{selectedBudget.creator.substring(0, 6)}...{selectedBudget.creator.substring(38)}</strong>
                </div>
                <div className="info-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedBudget.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Amount</h3>
                
                <div className="data-display">
                  <div className="amount-display">
                    {selectedBudget.isVerified && selectedBudget.decryptedValue ? 
                      <div className="decrypted-amount">
                        <div className="amount-value">{selectedBudget.decryptedValue}</div>
                        <span className="verified-badge large">✓ Verified</span>
                      </div> : 
                      decryptedAmount !== null ? 
                      <div className="decrypted-amount">
                        <div className="amount-value">{decryptedAmount}</div>
                        <span className="local-badge">Local</span>
                      </div> : 
                      <div className="encrypted-amount">
                        <div className="encrypted-icon">🔒</div>
                        <div className="encrypted-text">FHE Encrypted</div>
                      </div>
                    }
                  </div>
                  
                  {!selectedBudget.isVerified && isConnected && (
                    <button 
                      className={`decrypt-btn neon-btn ${decryptedAmount !== null ? 'decrypted' : ''}`}
                      onClick={async () => {
                        if (decryptedAmount !== null) {
                          setDecryptedAmount(null);
                        } else {
                          const value = await handleDecryptClick(selectedBudget.budgetId);
                          if (value !== null) {
                            setDecryptedAmount(value);
                          }
                        }
                      }}
                      disabled={isDecrypting || fheIsDecrypting}
                    >
                      {isDecrypting || fheIsDecrypting ? "Decrypting..." : 
                       decryptedAmount !== null ? "Clear" : 
                       selectedBudget.isVerified ? "Verified" : "Decrypt"}
                    </button>
                  )}
                </div>
                
                {selectedBudget.isVerified && (
                  <div className="verification-status">
                    <div className="status-icon">✓</div>
                    <div className="status-text">
                      <strong>On-chain Verified</strong>
                      <p>This value has been verified on the blockchain</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;