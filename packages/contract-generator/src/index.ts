import {
  type ArchitecturePlan,
  type ContractPattern,
  type GeneratedFile,
  type ProjectSpecification,
  inferPatternFromInput,
} from '@escrow-ai/project-spec';
import { sanitizeRustCrateName } from '@escrow-ai/stellar-core';

export interface ContractGenerationResult {
  pattern: ContractPattern;
  crateName: string;
  files: GeneratedFile[];
  metadata: {
    specVersion: string;
    sdkVersion: string;
    assumptions: string[];
    architectureUsed: boolean;
    patternSource: 'specification' | 'architecture';
    disclaimer: string;
  };
}

function buildCargoToml(crateName: string, description: string): string {
  return `[package]
name = "${crateName}"
version = "0.1.0"
edition = "2021"
description = "${description.replace(/"/g, '\\"').slice(0, 120)}"

[lib]
crate-type = ["cdylib"]

[dependencies]
soroban-sdk = "22.0.0"

[dev-dependencies]
soroban-sdk = { version = "22.0.0", features = ["testutils"] }

[profile.release]
opt-level = "z"
overflow-checks = true
debug = 0
strip = "symbols"
debug-assertions = false
panic = "abort"
codegen-units = 1
lto = true
`;
}

function buildEscrowContract(projectName: string): { lib: string; test: string } {
  const lib = `#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum EscrowError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InvalidState = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum EscrowStatus {
    Funded = 0,
    Released = 1,
    Refunded = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EscrowState {
    pub depositor: Address,
    pub beneficiary: Address,
    pub arbiter: Address,
    pub amount: i128,
    pub status: EscrowStatus,
}

#[contracttype]
pub enum DataKey {
    State,
}

/// ${projectName} — Bounded Soroban Escrow Smart Contract
#[contract]
pub struct EscrowContract;

#[contractimpl]
impl EscrowContract {
    pub fn initialize(
        env: Env,
        depositor: Address,
        beneficiary: Address,
        arbiter: Address,
        amount: i128,
    ) -> Result<(), EscrowError> {
        if env.storage().instance().has(&DataKey::State) {
            return Err(EscrowError::AlreadyInitialized);
        }
        if amount <= 0 {
            return Err(EscrowError::InvalidAmount);
        }
        depositor.require_auth();

        let state = EscrowState {
            depositor,
            beneficiary,
            arbiter,
            amount,
            status: EscrowStatus::Funded,
        };
        env.storage().instance().set(&DataKey::State, &state);
        env.events()
            .publish((symbol_short!("escrow"), symbol_short!("init")), amount);
        Ok(())
    }

    pub fn release(env: Env) -> Result<(), EscrowError> {
        let mut state: EscrowState = env
            .storage()
            .instance()
            .get(&DataKey::State)
            .ok_or(EscrowError::NotInitialized)?;

        if state.status != EscrowStatus::Funded {
            return Err(EscrowError::InvalidState);
        }
        state.arbiter.require_auth();
        state.status = EscrowStatus::Released;
        env.storage().instance().set(&DataKey::State, &state);
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("release")),
            state.amount,
        );
        Ok(())
    }

    pub fn refund(env: Env) -> Result<(), EscrowError> {
        let mut state: EscrowState = env
            .storage()
            .instance()
            .get(&DataKey::State)
            .ok_or(EscrowError::NotInitialized)?;

        if state.status != EscrowStatus::Funded {
            return Err(EscrowError::InvalidState);
        }
        state.arbiter.require_auth();
        state.status = EscrowStatus::Refunded;
        env.storage().instance().set(&DataKey::State, &state);
        env.events().publish(
            (symbol_short!("escrow"), symbol_short!("refund")),
            state.amount,
        );
        Ok(())
    }

    pub fn get_state(env: Env) -> Result<EscrowState, EscrowError> {
        env.storage()
            .instance()
            .get(&DataKey::State)
            .ok_or(EscrowError::NotInitialized)
    }
}

#[cfg(test)]
mod test;
`;

  const test = `use super::*;
use soroban_sdk::{testutils::Address as _, Address, Env};

#[test]
fn test_escrow_initialize_and_release() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(EscrowContract, ());
    let client = EscrowContractClient::new(&env, &contract_id);

    let depositor = Address::generate(&env);
    let beneficiary = Address::generate(&env);
    let arbiter = Address::generate(&env);

    client.initialize(&depositor, &beneficiary, &arbiter, &1_000_000);
    let state = client.get_state();
    assert_eq!(state.amount, 1_000_000);
    assert_eq!(state.status, EscrowStatus::Funded);

    client.release();
    let updated = client.get_state();
    assert_eq!(updated.status, EscrowStatus::Released);
}

#[test]
fn test_escrow_rejects_zero_amount() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(EscrowContract, ());
    let client = EscrowContractClient::new(&env, &contract_id);

    let depositor = Address::generate(&env);
    let beneficiary = Address::generate(&env);
    let arbiter = Address::generate(&env);

    let res = client.try_initialize(&depositor, &beneficiary, &arbiter, &0);
    assert!(res.is_err());
}
`;
  return { lib, test };
}

function buildBasicTokenContract(projectName: string): { lib: string; test: string } {
  const lib = `#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env, String,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TokenError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InsufficientBalance = 4,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Name,
    Balance(Address),
}

/// ${projectName} — Bounded Soroban Basic Token Contract
#[contract]
pub struct BasicTokenContract;

#[contractimpl]
impl BasicTokenContract {
    pub fn initialize(env: Env, admin: Address, name: String) -> Result<(), TokenError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(TokenError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Name, &name);
        Ok(())
    }

    pub fn mint(env: Env, to: Address, amount: i128) -> Result<(), TokenError> {
        if amount <= 0 {
            return Err(TokenError::InvalidAmount);
        }
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(TokenError::NotInitialized)?;
        admin.require_auth();

        let current = Self::balance(env.clone(), to.clone());
        let next = current
            .checked_add(amount)
            .ok_or(TokenError::InvalidAmount)?;
        env.storage()
            .persistent()
            .set(&DataKey::Balance(to.clone()), &next);
        env.events().publish(
            (symbol_short!("token"), symbol_short!("mint")),
            (to, amount),
        );
        Ok(())
    }

    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) -> Result<(), TokenError> {
        if amount <= 0 {
            return Err(TokenError::InvalidAmount);
        }
        from.require_auth();

        let from_bal = Self::balance(env.clone(), from.clone());
        if from_bal < amount {
            return Err(TokenError::InsufficientBalance);
        }
        let to_bal = Self::balance(env.clone(), to.clone());
        let new_to = to_bal
            .checked_add(amount)
            .ok_or(TokenError::InvalidAmount)?;

        env.storage()
            .persistent()
            .set(&DataKey::Balance(from.clone()), &(from_bal - amount));
        env.storage()
            .persistent()
            .set(&DataKey::Balance(to.clone()), &new_to);
        env.events().publish(
            (symbol_short!("token"), symbol_short!("xfer")),
            (from, to, amount),
        );
        Ok(())
    }

    pub fn balance(env: Env, owner: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Balance(owner))
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod test;
`;

  const test = `use super::*;
use soroban_sdk::{testutils::Address as _, Address, Env, String};

#[test]
fn test_mint_and_transfer() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(BasicTokenContract, ());
    let client = BasicTokenContractClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    client.initialize(&admin, &String::from_str(&env, "EscrowToken"));
    client.mint(&alice, &500);
    assert_eq!(client.balance(&alice), 500);

    client.transfer(&alice, &bob, &200);
    assert_eq!(client.balance(&alice), 300);
    assert_eq!(client.balance(&bob), 200);
}
`;
  return { lib, test };
}

function buildAccessControlContract(projectName: string): { lib: string; test: string } {
  const lib = `#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env, Symbol,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AccessError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Role(Address, Symbol),
}

/// ${projectName} — Bounded Soroban Role-Based Access Control Contract
#[contract]
pub struct AccessControlContract;

#[contractimpl]
impl AccessControlContract {
    pub fn initialize(env: Env, admin: Address) -> Result<(), AccessError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(AccessError::AlreadyInitialized);
        }
        admin.require_auth();
        env.storage().instance().set(&DataKey::Admin, &admin);
        Ok(())
    }

    pub fn grant_role(env: Env, account: Address, role: Symbol) -> Result<(), AccessError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(AccessError::NotInitialized)?;
        admin.require_auth();
        env.storage()
            .persistent()
            .set(&DataKey::Role(account.clone(), role.clone()), &true);
        env.events().publish(
            (symbol_short!("rbac"), symbol_short!("grant")),
            (account, role),
        );
        Ok(())
    }

    pub fn revoke_role(env: Env, account: Address, role: Symbol) -> Result<(), AccessError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(AccessError::NotInitialized)?;
        admin.require_auth();
        env.storage()
            .persistent()
            .set(&DataKey::Role(account.clone(), role.clone()), &false);
        env.events().publish(
            (symbol_short!("rbac"), symbol_short!("revoke")),
            (account, role),
        );
        Ok(())
    }

    pub fn has_role(env: Env, account: Address, role: Symbol) -> bool {
        env.storage()
            .persistent()
            .get(&DataKey::Role(account, role))
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod test;
`;

  const test = `use super::*;
use soroban_sdk::{symbol_short, testutils::Address as _, Address, Env};

#[test]
fn test_grant_and_revoke_role() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(AccessControlContract, ());
    let client = AccessControlContractClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let operator = Address::generate(&env);
    let role = symbol_short!("OPERATOR");

    client.initialize(&admin);
    assert!(!client.has_role(&operator, &role));

    client.grant_role(&operator, &role);
    assert!(client.has_role(&operator, &role));

    client.revoke_role(&operator, &role);
    assert!(!client.has_role(&operator, &role));
}
`;
  return { lib, test };
}

function buildSimplePaymentsContract(projectName: string): { lib: string; test: string } {
  const lib = `#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PaymentError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
}

#[contracttype]
pub enum DataKey {
    Treasury,
    TotalRouted,
}

/// ${projectName} — Bounded Soroban Simple Payments Router Contract
#[contract]
pub struct SimplePaymentsContract;

#[contractimpl]
impl SimplePaymentsContract {
    pub fn initialize(env: Env, treasury: Address) -> Result<(), PaymentError> {
        if env.storage().instance().has(&DataKey::Treasury) {
            return Err(PaymentError::AlreadyInitialized);
        }
        treasury.require_auth();
        env.storage().instance().set(&DataKey::Treasury, &treasury);
        env.storage().instance().set(&DataKey::TotalRouted, &0i128);
        Ok(())
    }

    pub fn record_payment(
        env: Env,
        payer: Address,
        recipient: Address,
        amount: i128,
    ) -> Result<i128, PaymentError> {
        if amount <= 0 {
            return Err(PaymentError::InvalidAmount);
        }
        if !env.storage().instance().has(&DataKey::Treasury) {
            return Err(PaymentError::NotInitialized);
        }
        payer.require_auth();

        let total: i128 = env
            .storage()
            .instance()
            .get(&DataKey::TotalRouted)
            .unwrap_or(0);
        let updated = total
            .checked_add(amount)
            .ok_or(PaymentError::InvalidAmount)?;
        env.storage()
            .instance()
            .set(&DataKey::TotalRouted, &updated);
        env.events().publish(
            (symbol_short!("pay"), symbol_short!("sent")),
            (payer, recipient, amount),
        );
        Ok(updated)
    }

    pub fn get_total_routed(env: Env) -> i128 {
        env.storage()
            .instance()
            .get(&DataKey::TotalRouted)
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod test;
`;

  const test = `use super::*;
use soroban_sdk::{testutils::Address as _, Address, Env};

#[test]
fn test_record_payment() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(SimplePaymentsContract, ());
    let client = SimplePaymentsContractClient::new(&env, &contract_id);

    let treasury = Address::generate(&env);
    let payer = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.initialize(&treasury);
    let total = client.record_payment(&payer, &recipient, &2500);
    assert_eq!(total, 2500);
    assert_eq!(client.get_total_routed(), 2500);
}
`;
  return { lib, test };
}

function buildMilestonePaymentsContract(projectName: string): { lib: string; test: string } {
  const lib = `#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MilestoneError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    MilestoneNotFound = 4,
    AlreadyApproved = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Milestone {
    pub id: u32,
    pub amount: i128,
    pub approved: bool,
}

#[contracttype]
pub enum DataKey {
    Client,
    Contractor,
    Milestone(u32),
}

/// ${projectName} — Bounded Soroban Milestone Payments Contract
#[contract]
pub struct MilestonePaymentsContract;

#[contractimpl]
impl MilestonePaymentsContract {
    pub fn initialize(
        env: Env,
        client: Address,
        contractor: Address,
    ) -> Result<(), MilestoneError> {
        if env.storage().instance().has(&DataKey::Client) {
            return Err(MilestoneError::AlreadyInitialized);
        }
        client.require_auth();
        env.storage().instance().set(&DataKey::Client, &client);
        env.storage()
            .instance()
            .set(&DataKey::Contractor, &contractor);
        Ok(())
    }

    pub fn add_milestone(env: Env, id: u32, amount: i128) -> Result<(), MilestoneError> {
        if amount <= 0 {
            return Err(MilestoneError::InvalidAmount);
        }
        let client: Address = env
            .storage()
            .instance()
            .get(&DataKey::Client)
            .ok_or(MilestoneError::NotInitialized)?;
        client.require_auth();

        let milestone = Milestone {
            id,
            amount,
            approved: false,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Milestone(id), &milestone);
        env.events().publish(
            (symbol_short!("mile"), symbol_short!("added")),
            (id, amount),
        );
        Ok(())
    }

    pub fn approve_milestone(env: Env, id: u32) -> Result<(), MilestoneError> {
        let client: Address = env
            .storage()
            .instance()
            .get(&DataKey::Client)
            .ok_or(MilestoneError::NotInitialized)?;
        client.require_auth();

        let mut milestone: Milestone = env
            .storage()
            .persistent()
            .get(&DataKey::Milestone(id))
            .ok_or(MilestoneError::MilestoneNotFound)?;
        if milestone.approved {
            return Err(MilestoneError::AlreadyApproved);
        }
        milestone.approved = true;
        env.storage()
            .persistent()
            .set(&DataKey::Milestone(id), &milestone);
        env.events()
            .publish((symbol_short!("mile"), symbol_short!("approve")), id);
        Ok(())
    }

    pub fn get_milestone(env: Env, id: u32) -> Result<Milestone, MilestoneError> {
        env.storage()
            .persistent()
            .get(&DataKey::Milestone(id))
            .ok_or(MilestoneError::MilestoneNotFound)
    }
}

#[cfg(test)]
mod test;
`;

  const test = `use super::*;
use soroban_sdk::{testutils::Address as _, Address, Env};

#[test]
fn test_milestone_lifecycle() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(MilestonePaymentsContract, ());
    let contract = MilestonePaymentsContractClient::new(&env, &contract_id);

    let client = Address::generate(&env);
    let contractor = Address::generate(&env);

    contract.initialize(&client, &contractor);
    contract.add_milestone(&1, &5000);
    assert!(!contract.get_milestone(&1).approved);

    contract.approve_milestone(&1);
    assert!(contract.get_milestone(&1).approved);
}
`;
  return { lib, test };
}

export function generateSorobanContract(
  spec: ProjectSpecification,
  architecture?: ArchitecturePlan | null
): ContractGenerationResult {
  if (spec.projectType !== 'soroban_contract') {
    throw new Error('Contract generator only accepts soroban_contract specifications');
  }

  const pattern: ContractPattern = (
    ['escrow', 'basic_token', 'access_control', 'simple_payments', 'milestone_payments'].includes(spec.pattern)
      ? spec.pattern
      : inferPatternFromInput('soroban_contract', spec.description)
  ) as ContractPattern;

  // Validate consistency between specification and architecture when both are provided.
  if (architecture && architecture.pattern && architecture.pattern !== pattern) {
    throw new Error(
      `Architecture pattern '${architecture.pattern}' conflicts with specification pattern '${pattern}'.`
    );
  }

  const crateName = sanitizeRustCrateName(spec.projectName);
  const sources =
    pattern === 'basic_token'
      ? buildBasicTokenContract(spec.projectName)
      : pattern === 'access_control'
        ? buildAccessControlContract(spec.projectName)
        : pattern === 'simple_payments'
          ? buildSimplePaymentsContract(spec.projectName)
          : pattern === 'milestone_payments'
            ? buildMilestonePaymentsContract(spec.projectName)
            : buildEscrowContract(spec.projectName);

  const readme = `# ${spec.projectName}

Bounded Soroban smart contract generated by **EscrowAI**.

- **Pattern:** \`${pattern}\`
- **Target Network:** \`${spec.targetNetwork}\`
- **Spec Version:** \`${spec.schemaVersion}\`

${architecture ? `## Architecture

${architecture.summary}

**Modules:**
${architecture.modules.map((m) => `- \`${m.name}\` (${m.path}): ${m.responsibility}`).join('\n')}

**Entry Points:**
${architecture.entryPoints.map((e) => `- \`${e.name}\`: ${e.returns} (auth required: ${e.authRequired})`).join('\n')}

**Security Controls:**
${architecture.securityControls.map((c) => `- ${c}`).join('\n')}

`
: ''
}

## Functional Requirements

${spec.functionalRequirements.map((r) => `- ${r}`).join('\n') || 'None specified.'}

## Inputs

${spec.inputs.map((i) => `- \`${i.name}\` (\`${i.type}\`): ${i.description}`).join('\n') || 'None specified.'}

## Outputs

${spec.outputs.map((o) => `- \`${o.name}\` (\`${o.type}\`): ${o.description}`).join('\n') || 'None specified.'}

## Build & Test

\`\`\`bash
cargo test
cargo build --target wasm32-unknown-unknown --release
\`\`\`

> **Security Notice:** Automated generation and static checks do not constitute a security audit. Review all authorization and storage logic carefully before deploying.
`;

  const files: GeneratedFile[] = [
    {
      path: 'Cargo.toml',
      language: 'toml',
      content: buildCargoToml(crateName, spec.description),
      description: 'Cargo manifest with pinned soroban-sdk dependency',
    },
    {
      path: 'src/lib.rs',
      language: 'rust',
      content: sources.lib,
      description: 'Soroban smart contract implementation',
    },
    {
      path: 'src/test.rs',
      language: 'rust',
      content: sources.test,
      description: 'Soroban unit tests using Env::default()',
    },
    {
      path: 'README.md',
      language: 'markdown',
      content: readme,
      description: 'Build, test, and security notice documentation',
    },
  ];

  return {
    pattern,
    crateName,
    files,
    metadata: {
      specVersion: spec.schemaVersion,
      sdkVersion: 'soroban-sdk 22.0.0',
      assumptions: spec.assumptions,
      architectureUsed: Boolean(architecture && architecture.modules.length > 0),
      patternSource: architecture && architecture.pattern ? 'architecture' : 'specification',
      disclaimer:
        'Generated code is untrusted until compiled, tested, and reviewed by a human developer.',
    },
  };
}
