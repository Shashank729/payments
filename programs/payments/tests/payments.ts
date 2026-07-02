/* 
   1 --> Transfer SOL from one wallet to another
   2 --> Transfer spl token from one wallet to another
   3 --> Transfer SOL from one wallet to pda
   4 --> Transfer spl token from one wallet to pda
   5 --> Transfer SOL from pda to one wallet & store that data
   6 --> Transfer spl token from pda to one wallet & store that data 
*/

import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import BN from "bn.js";
import { assert } from "chai";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  getAccount,
  getOrCreateAssociatedTokenAccount,
  transfer,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

describe("payments", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.payments as Program;

  it("transfers SOL from sender to recipient", async () => {
    const recipient = new PublicKey(
      "7R1w1QzyXZxJih7mw5hcFQP86odNwnuK4tgZ5EsPWLGm",
    );
    const amount = new BN(1_000_000);
    const recipientBalanceBefore = await provider.connection.getBalance(
      recipient,
    );

    const tx = await program.methods
      .sendSol(amount)
      .accounts({
        sender: provider.wallet.publicKey,
        recipient: recipient,
      })
      .rpc();

    const recipientBalanceAfter = await provider.connection.getBalance(
      recipient,
    );

    assert.equal(
      recipientBalanceAfter - recipientBalanceBefore,
      amount.toNumber(),
    );

    console.log("Your transaction signature", tx);
  });

  it("transfers SPL tokens from sender to recipient", async () => {
    const payer = (
      provider.wallet as typeof provider.wallet & {
        payer: Keypair;
      }
    ).payer;

    const recipient = new PublicKey(
      "7R1w1QzyXZxJih7mw5hcFQP86odNwnuK4tgZ5EsPWLGm",
    );
    const mint = new PublicKey("92WQ4WdXPrxpvsZ23Qa5JfyHFeuqvWJXW38z6G1WmqLb");

    const fromAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      payer.publicKey,
    );

    const toAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      recipient,
    );

    const fromBefore = await getAccount(provider.connection, fromAta.address);
    const toBefore = await getAccount(provider.connection, toAta.address);

    const tx = await program.methods
      .sendSplTokens(new BN(25_000_000_000))
      .accounts({
        from: payer.publicKey,
        fromAta: fromAta.address,
        toAta: toAta.address,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const fromAfter = await getAccount(provider.connection, fromAta.address);
    const toAfter = await getAccount(provider.connection, toAta.address);

    assert.equal(
      Number(fromAfter.amount),
      Number(fromBefore.amount) - 25_000_000_000,
    );
    assert.equal(
      Number(toAfter.amount),
      Number(toBefore.amount) + 25_000_000_000,
    );

    console.log("Your SPL token transaction signature", tx);
  });

  it("transfers SOL from sender to a PDA", async () => {
    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("first_pda")],
      program.programId,
    );

    const amount = new BN(1_000_000);
    const pdaBalanceBefore = await provider.connection.getBalance(pda);

    const tx = await program.methods
      .sendSolToPda(amount)
      .accounts({
        signer: provider.wallet.publicKey,
        pdaAccount: pda,
      })
      .rpc();

    const pdaBalanceAfter = await provider.connection.getBalance(pda);

    assert.equal(pdaBalanceAfter - pdaBalanceBefore, amount.toNumber());

    console.log("Your SOL-to-PDA transaction signature", tx);
  });

  it("transfers SPL tokens from sender to PDA", async () => {
    const payer = (
      provider.wallet as typeof provider.wallet & {
        payer: Keypair;
      }
    ).payer;

    const mint = new PublicKey("92WQ4WdXPrxpvsZ23Qa5JfyHFeuqvWJXW38z6G1WmqLb");

    const [pdaAuthority] = PublicKey.findProgramAddressSync(
      [Buffer.from("spl_token_pda")],
      program.programId,
    );

    const fromAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      provider.wallet.publicKey,
      true,
    );

    const toAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      pdaAuthority,
      true,
    );

    const amount = new BN(10_000_000_000);
    const toBefore = await getAccount(provider.connection, toAta.address);

    const tx = await program.methods
      .sendSplToPda(amount)
      .accounts({
        from: payer.publicKey,
        to: toAta.address,
        fromAta: fromAta.address,
        pdaAuthority: pdaAuthority,
        mint: mint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const toAfter = await getAccount(provider.connection, toAta.address);

    assert.equal(
      Number(toAfter.amount),
      Number(toBefore.amount) + amount.toNumber(),
    );

    console.log("Your SPL-to-PDA transaction signature", tx);
  });

  it("transfers SOL from a PDA back to a wallet", async () => {
    const payer = (
      provider.wallet as typeof provider.wallet & {
        payer: Keypair;
      }
    ).payer;

    const [pda] = PublicKey.findProgramAddressSync(
      [Buffer.from("sol_pda")],
      program.programId,
    );

    // Fund the PDA first so it has lamports to send back out.
    const fundTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: pda,
        lamports: 2_000_000_000,
      }),
    );
    await provider.sendAndConfirm(fundTx);

    const recipient = Keypair.generate().publicKey;
    const amount = new BN(1_000_000_000);

    const pdaBefore = await provider.connection.getBalance(pda);
    const recipientBefore = await provider.connection.getBalance(recipient);

    const tx = await program.methods
      .sendSolFromPda(amount)
      .accounts({
        pdaAccount: pda,
        to: recipient,
      })
      .rpc();

    const pdaAfter = await provider.connection.getBalance(pda);
    const recipientAfter = await provider.connection.getBalance(recipient);

    assert.equal(recipientAfter - recipientBefore, amount.toNumber());
    assert.equal(pdaBefore - pdaAfter, amount.toNumber());

    console.log("Your SOL-from-PDA transaction signature", tx);
  });

  it("transfers SPL tokens from a PDA back to a wallet", async () => {
    const payer = (
      provider.wallet as typeof provider.wallet & {
        payer: Keypair;
      }
    ).payer;

    const mint = new PublicKey("92WQ4WdXPrxpvsZ23Qa5JfyHFeuqvWJXW38z6G1WmqLb");

    const [pdaAuthority] = PublicKey.findProgramAddressSync(
      [Buffer.from("spl_pda")],
      program.programId,
    );

    // Source ATA owned by the PDA, and the payer's own ATA used to fund it.
    const pdaAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      pdaAuthority,
      true,
    );
    const payerAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      payer.publicKey,
    );

    // Recipient wallet + its ATA (the withdrawal destination).
    const recipient = Keypair.generate().publicKey;
    const toAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      payer,
      mint,
      recipient,
    );

    // Fund the PDA's ATA so it has tokens to send back out.
    await transfer(
      provider.connection,
      payer,
      payerAta.address,
      pdaAta.address,
      payer,
      2_000_000_000,
    );

    const amount = new BN(1_000_000_000);
    const pdaAtaBefore = await getAccount(provider.connection, pdaAta.address);
    const toAtaBefore = await getAccount(provider.connection, toAta.address);

    const tx = await program.methods
      .sendSplFromPda(amount)
      .accounts({
        pdaAta: pdaAta.address,
        toAta: toAta.address,
        pdaAuthority: pdaAuthority,
        toAccount: recipient,
        mint: mint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const pdaAtaAfter = await getAccount(provider.connection, pdaAta.address);
    const toAtaAfter = await getAccount(provider.connection, toAta.address);

    assert.equal(
      Number(pdaAtaBefore.amount) - Number(pdaAtaAfter.amount),
      amount.toNumber(),
    );
    assert.equal(
      Number(toAtaAfter.amount) - Number(toAtaBefore.amount),
      amount.toNumber(),
    );

    console.log("Your SPL-from-PDA transaction signature", tx);
  });
});
