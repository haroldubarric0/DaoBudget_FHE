pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DaoBudget_FHE is ZamaEthereumConfig {
    
    struct BudgetData {
        string name;                    
        euint32 encryptedValue;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedValue; 
        bool isVerified; 
    }
    

    mapping(string => BudgetData) public budgetData;
    
    string[] public budgetIds;
    
    event BudgetDataCreated(string indexed budgetId, address indexed creator);
    event DecryptionVerified(string indexed budgetId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createBudgetData(
        string calldata budgetId,
        string calldata name,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(budgetData[budgetId].name).length == 0, "Budget data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        budgetData[budgetId] = BudgetData({
            name: name,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        FHE.allowThis(budgetData[budgetId].encryptedValue);
        
        FHE.makePubliclyDecryptable(budgetData[budgetId].encryptedValue);
        
        budgetIds.push(budgetId);
        
        emit BudgetDataCreated(budgetId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata budgetId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(budgetData[budgetId].name).length > 0, "Budget data does not exist");
        require(!budgetData[budgetId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(budgetData[budgetId].encryptedValue);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        budgetData[budgetId].decryptedValue = decodedValue;
        budgetData[budgetId].isVerified = true;
        
        emit DecryptionVerified(budgetId, decodedValue);
    }
    
    function getEncryptedValue(string calldata budgetId) external view returns (euint32) {
        require(bytes(budgetData[budgetId].name).length > 0, "Budget data does not exist");
        return budgetData[budgetId].encryptedValue;
    }
    
    function getBudgetData(string calldata budgetId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        require(bytes(budgetData[budgetId].name).length > 0, "Budget data does not exist");
        BudgetData storage data = budgetData[budgetId];
        
        return (
            data.name,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    function getAllBudgetIds() external view returns (string[] memory) {
        return budgetIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}