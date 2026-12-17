const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying TouristSafetyRegistry with:", deployer.address);

  const Registry = await hre.ethers.getContractFactory("TouristSafetyRegistry");
  const registry = await Registry.deploy(deployer.address);
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log("TouristSafetyRegistry deployed to:", address);

  const artifact = await hre.artifacts.readArtifact("TouristSafetyRegistry");
  const exportDir = path.join(__dirname, "..", "..", "services", "api", "src", "services", "blockchain");
  fs.mkdirSync(exportDir, { recursive: true });
  fs.writeFileSync(
    path.join(exportDir, "contract-deployment.json"),
    JSON.stringify({ address, network: hre.network.name, abi: artifact.abi }, null, 2)
  );
  console.log("Exported ABI & address to services/api/src/services/blockchain/contract-deployment.json");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
