# First Verified Cardano Preprod Report Anchor Record (`df-report-v1`)

This document preserves the auditable verification record of DisasterFund's first live `df-report-v1` report hash anchor on **Cardano Preprod** without duplicating database rows or modifying the verified snapshot.

## 1. On-Chain Transaction Summary (Verified via Koios Preprod)

- **Network:** Cardano Preprod (`networkId = 0`)
- **Provider Used:** Koios Preprod REST API v1 (`https://preprod.koios.rest/api/v1`) via `cardano-public-verify` Edge Function
- **Transaction Hash:** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe`
- **CardanoScan Explorer:** https://preprod.cardanoscan.io/transaction/d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe
- **Confirmation Status:** `confirmed`
- **Block Height:** `5517008`
- **Block Hash:** `0e3eb55ead177bd09e29cc4882974965e9f2014d4b2ac6428cad4624458b7b12`
- **Block Timestamp (UTC):** `2026-12-11 15:17:36 UTC` (`1797002256`)
- **Confirmations Observed:** `22` (user check), `30` (post-anchor live audit via Koios)

## 2. Anchored Report & Metadata Verification

- **Campaign ID:** `0bb68ad0-8798-42e4-84b8-82b303e68888` (`is_published = true`)
- **Report Reference:** `rpt-0bb68ad0-8798-42e4-84b8-82b303e68888-v1`
- **Report Version:** `1`
- **Metadata Label:** `100000`
- **Metadata Schema:** `df-report-v1`
- **Metadata Event:** `report_anchor`
- **Snapshot SHA-256 Digest (Canonical UTF-8 JSON):**
  `2c11d18fd6160cc906e53075b7466b164c832ee36a039da7a9df4bbd53cfeb5b`
- **On-Chain `metadata["100000"].report_hash`:**
  `2c11d18fd6160cc906e53075b7466b164c832ee36a039da7a9df4bbd53cfeb5b`

## 3. Supabase Persistence Record (`public.report_anchors`)

- **Anchor Row ID:** `1c844c05-212a-474f-b65e-bdaea977dd63`
- **Stored Status:** `confirmed` (`confirmations = 18` at `verified_at = 2026-12-11 15:24:23.148687+00`)
- **Submitted Timestamp:** `2026-12-11 15:17:10.039205+00`
- **Campaign Summary Link (`public.campaigns.cardano_reference_id`):** `d40e53ec21147f5f3f50cf2934bf54440f375328dbe659667c72c32b4949c0fe`

## 4. Verification Scope Statement

Cryptographic hash verification confirms that the recorded approved public report snapshot matches the immutable SHA-256 digest anchored on Cardano Preprod and has not been altered since anchoring. It does **not** independently prove the real-world truthfulness of underlying expenses or aid deliveries.
