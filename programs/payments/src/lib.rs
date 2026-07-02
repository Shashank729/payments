pub mod constants;
pub mod error;
pub mod instructions;

use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

pub use constants::*;
pub use instructions::*;

declare_id!("4YG6A7SxmWaMJKRqUrfBMVrH8KFSHT53Fr9RBRGv1toJ");

#[program]
pub mod payments {
    use anchor_lang::solana_program::program::invoke_signed;

use super::*;

    pub fn send_sol(ctx: Context<SendSol>, amount: u64) -> Result<()> {
        
        let ix = system_instruction::transfer(
            &ctx.accounts.sender.key(),
            &ctx.accounts.recipient.key(),
            amount
        );

        anchor_lang::solana_program::program::invoke(
            &ix,
            &[
                ctx.accounts.sender.to_account_info(),
                ctx.accounts.recipient.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
        )?;
        
        Ok(())
    }

    pub fn send_spl_tokens(ctx: Context<SendSpl>, amount: u64) -> Result<()> {

        let cpi_accounts = Transfer {
            from: ctx.accounts.from_ata.to_account_info(),
            to: ctx.accounts.to_ata.to_account_info(),
            authority: ctx.accounts.from.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(ctx.accounts.token_program.key(), cpi_accounts);

        token::transfer(cpi_ctx, amount)?;

        Ok(())
    } 

    pub fn send_sol_to_pda(ctx: Context<SendSolToPda>, amount: u64) -> Result<()> {

        let system_program = &ctx.accounts.system_program;
        let from_acc = &ctx.accounts.signer;
        let to_acc = &ctx.accounts.pda_account;

        let cpi_accounts = system_program::Transfer {
            from: from_acc.to_account_info(),
            to: to_acc.to_account_info(),
        };

        let cpi_context = CpiContext::new(system_program.key(), cpi_accounts);

        system_program::transfer(cpi_context, amount)?;

        Ok(())
    }

    pub fn send_spl_to_pda(ctx: Context<SendSplToPda>, amount: u64) -> Result<()> {
        let cpi_accounts = Transfer {
            from: ctx.accounts.from_ata.to_account_info(),
            to: ctx.accounts.to.to_account_info(),
            authority: ctx.accounts.from.to_account_info(),
        };

        let cpi_program = ctx.accounts.token_program.key();
        let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
        token::transfer(cpi_ctx, amount)?;

        Ok(())
    }

    pub fn send_sol_from_pda(ctx: Context<SendSolFromPda>, amount: u64) -> Result<()> {
        let pda_account = &ctx.accounts.pda_account;
        let to = &ctx.accounts.to;
        let system_program = &ctx.accounts.system_program;

        let transfer_instruction = system_instruction::transfer(
            &pda_account.key(), 
            &to.key(), 
            amount
        );

        let pda_seeds: &[&[u8]] = &[
            b"sol_pda",
            &[ctx.bumps.pda_account],
        ];

        let signer_seeds = &[&pda_seeds[..]];

        invoke_signed(&transfer_instruction, &[
            pda_account.to_account_info(),
            to.to_account_info(),
            system_program.to_account_info(),
        ], signer_seeds
        )?;


        Ok(())
    }

    pub fn send_spl_from_pda(ctx: Context<SendSplFromPda>, amount: u64) -> Result<()> {

        let seeds: &[&[u8]] = &[
            b"spl_pda",
            &[ctx.bumps.pda_authority]
        ];

        let signer_seeds = &[&seeds[..]];

        let cpi_accounts = Transfer {
            from: ctx.accounts.pda_ata.to_account_info(),
            to: ctx.accounts.to_ata.to_account_info(),
            authority: ctx.accounts.pda_authority.to_account_info(),
        };

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.key(), 
            cpi_accounts, 
            signer_seeds
        );

        token::transfer(cpi_ctx, amount)?;


        Ok(())
    }
}

#[derive(Accounts)]
pub struct SendSol<'info> {
    #[account(mut)]
    pub sender: Signer<'info>,
    /// CHECK: The recipient only receives lamports via the system program.
    #[account(mut)]
    pub recipient: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>

}

#[derive(Accounts)]
pub struct SendSpl<'info>{
    pub from: Signer<'info>,
    #[account(mut)]
    pub from_ata: Account<'info, TokenAccount>,
    #[account(mut)]
    pub to_ata: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SendSolToPda<'info>{
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: The PDA that will receive the SOL
    #[account(mut, seeds=[b"first_pda"], bump)]
    pub pda_account: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>
}

#[derive(Accounts)]
pub struct SendSplToPda<'info>{
    #[account(mut)]
    pub from: Signer<'info>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = pda_authority,
    )]
    pub to: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = from,
    )]
    pub from_ata: Account<'info, TokenAccount>,
    /// CHECK: PDA used only as the authority of the destination ATA; validated by the seeds/bump constraint.
    #[account( seeds = [b"spl_token_pda"], bump)]
    pub pda_authority: UncheckedAccount<'info>,
    pub mint: Account<'info, token::Mint>,
    pub token_program: Program<'info, Token>

}

#[derive(Accounts)]
pub struct SendSolFromPda<'info>{
    /// CHECK: This is the pda holding SOL
    #[account(
        mut,
        seeds = [b"sol_pda"],
        bump
    )]
    pub pda_account: UncheckedAccount<'info>,
    /// CHECK: This will receive SOL
    #[account(mut)]
    pub to: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>
}

#[derive(Accounts)]
pub struct SendSplFromPda<'info>{
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = pda_authority
    )]
    pub pda_ata: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = to_account
    )]
    pub to_ata: Account<'info, TokenAccount>,
    /// CHECK: pda authority is just the authority of the pda_ata
    #[account(seeds=[b"spl_pda"], bump)]
    pub pda_authority: UncheckedAccount<'info>,
    /// CHECK: to_account is just the recepient's owner
    pub to_account: UncheckedAccount<'info>,
    pub mint: Account<'info, token::Mint>,
    pub token_program: Program<'info, Token>
}