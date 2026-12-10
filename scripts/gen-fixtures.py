#!/usr/bin/env python3
"""Generate Radar demo fixtures.

These are RECORDED/DEMO responses hand-crafted to match the real shapes of
CoinGecko onchain (GeckoTerminal-style) endpoints and Solana JSON-RPC.
They exist so Radar runs end-to-end with zero setup. Every figure produced
from them is labeled "demo data" in the UI/CLI and must never be presented
as live market data. Token addresses for BONK/WIF/JUP/POPCAT are the real
Solana mints; SOLAR/MOONCAT/GOLDX are fictional demo tokens.
"""
import json, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

B58 = set("123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz")
def check_addr(a: str) -> str:
    assert 32 <= len(a) <= 44 and all(c in B58 for c in a), a
    return a

BONK = check_addr("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263")
WIF = check_addr("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm")
JUP = check_addr("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")
POPCAT = check_addr("7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr")
SOLAR = check_addr("SoLar9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWxYz")
MOONCAT = check_addr("MoonCat7hJkPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx")
GOLDX = check_addr("GoLdX5mNpQrStUvWxYz9xK2mPqWzRvTnB4cXdYeFhGj")
WSOL = check_addr("So11111111111111111111111111111111111111112")
USDC = check_addr("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
DEMO_WALLET = check_addr("RadarDemoWa11et9xK2mPqWzRvTnB4cXdYeFhGjKmN")

def pool(pool_addr, base_addr, base_sym, quote_sym, price, liq, fdv, mcap,
         vol24, vol1h, ch1, ch24, buys, sells, created, dex="raydium"):
    return {
        "id": f"solana_{pool_addr}",
        "type": "pool",
        "attributes": {
            "base_token_price_usd": str(price),
            "quote_token_price_usd": "187.42",
            "base_token_price_native_currency": str(price / 187.42),
            "quote_token_price_native_currency": "1.0",
            "base_token_price_quote_token": str(price / 187.42),
            "quote_token_price_base_token": str(187.42 / price),
            "address": pool_addr,
            "name": f"{base_sym} / {quote_sym}",
            "pool_created_at": created,
            "fdv_usd": str(fdv),
            "market_cap_usd": str(mcap) if mcap else None,
            "price_change_percentage": {"m5": str(round(ch1 / 6, 2)), "h1": str(ch1), "h6": str(round(ch24 * 0.6, 2)), "h24": str(ch24)},
            "transactions": {"m5": {"buys": buys // 40, "sells": sells // 40, "buyers": buys // 60, "sellers": sells // 60},
                             "h1": {"buys": buys // 8, "sells": sells // 8, "buyers": buys // 12, "sellers": sells // 12},
                             "h6": {"buys": buys // 2, "sells": sells // 2, "buyers": buys // 3, "sellers": sells // 3},
                             "h24": {"buys": buys, "sells": sells, "buyers": buys * 2 // 3, "sellers": sells * 2 // 3}},
            "volume_usd": {"m5": str(vol1h / 12), "h1": str(vol1h), "h6": str(vol24 * 0.55), "h24": str(vol24)},
            "reserve_in_usd": str(liq),
        },
        "relationships": {
            "base_token": {"data": {"id": f"solana_{base_addr}", "type": "token"}},
            "quote_token": {"data": {"id": f"solana_{WSOL}", "type": "token"}},
            "dex": {"data": {"id": dex, "type": "dex"}},
        },
    }

def tok_included(addr, name, sym):
    return {"id": f"solana_{addr}", "type": "token",
            "attributes": {"address": addr, "name": name, "symbol": sym, "image_url": None,
                           "coingecko_coin_id": None, "decimals": 6}}

# Pool addresses (demo)
P_BONK = check_addr("8sLbNZoA1cfnvMJLPfp98ZLAnFSYCFApfJKMbiXNLwxj")
P_WIF = check_addr("2nMFkBPRaHpeXoR5D8kP5hYvKq9mPqWzRvTnB4cXdYeF")
P_JUP = check_addr("9JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvC")
P_POP = check_addr("6pQpCat9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx")
P_SOLAR = check_addr("5oLar9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWxYz")
P_MOON = check_addr("4MoonCat7hJkPqWzRvTnB4cXdYeFhGjKmNpQrStUvW")
P_GOLD = check_addr("3GoLdX5mNpQrStUvWxYz9xK2mPqWzRvTnB4cXdYeFhG")

trending = {
    "data": [
        pool(P_POP, POPCAT, "POPCAT", "SOL", 0.8421, 4_820_000, 824_000_000, 824_000_000,
             18_400_000, 2_900_000, 21.4, 64.8, 48210, 30115, "2024-03-04T00:00:00Z"),
        pool(P_BONK, BONK, "BONK", "SOL", 0.00002184, 9_640_000, 1_930_000_000, 1_930_000_000,
             42_000_000, 2_100_000, 1.8, 6.4, 92140, 88420, "2023-01-15T00:00:00Z"),
        pool(P_WIF, WIF, "WIF", "SOL", 1.284, 11_200_000, 1_284_000_000, 1_284_000_000,
             38_500_000, 1_800_000, -0.9, -3.2, 61230, 65480, "2023-11-20T00:00:00Z"),
        pool(P_JUP, JUP, "JUP", "SOL", 0.512, 14_800_000, 6_900_000_000, 1_640_000_000,
             24_600_000, 1_150_000, 0.7, 2.1, 30120, 28940, "2024-01-31T00:00:00Z"),
    ],
    "included": [tok_included(POPCAT, "Popcat", "POPCAT"), tok_included(BONK, "Bonk", "BONK"),
                 tok_included(WIF, "dogwifhat", "WIF"), tok_included(JUP, "Jupiter", "JUP"),
                 tok_included(WSOL, "Wrapped SOL", "SOL")],
}

new_pools = {
    "data": [
        pool(P_SOLAR, SOLAR, "SOLAR", "SOL", 0.004182, 184_000, 4_182_000, 3_940_000,
             612_000, 96_000, 8.6, 41.2, 8420, 6110, "2026-12-11T02:14:00Z", dex="raydium"),
        pool(P_GOLD, GOLDX, "GOLDX", "SOL", 2684.50, 96_000, 26_845_000, 26_845_000,
             88_000, 9_400, 0.4, 1.1, 640, 512, "2026-12-10T18:40:00Z", dex="orca"),
        pool(P_MOON, MOONCAT, "MOONCAT", "SOL", 0.000000913, 6_820, 913_000, None,
             41_000, 22_000, 88.0, 312.0, 1980, 410, "2026-12-11T06:58:00Z", dex="raydium"),
    ],
    "included": [tok_included(SOLAR, "Solar Protocol", "SOLAR"), tok_included(GOLDX, "GoldX Tokenized", "GOLDX"),
                 tok_included(MOONCAT, "MoonCat", "MOONCAT"), tok_included(WSOL, "Wrapped SOL", "SOL")],
}

megafilter = {
    "data": [
        pool(P_SOLAR, SOLAR, "SOLAR", "SOL", 0.004182, 184_000, 4_182_000, 3_940_000,
             612_000, 96_000, 8.6, 41.2, 8420, 6110, "2026-12-11T02:14:00Z"),
        pool(P_POP, POPCAT, "POPCAT", "SOL", 0.8421, 4_820_000, 824_000_000, 824_000_000,
             18_400_000, 2_900_000, 21.4, 64.8, 48210, 30115, "2024-03-04T00:00:00Z"),
    ],
    "included": [tok_included(SOLAR, "Solar Protocol", "SOLAR"), tok_included(POPCAT, "Popcat", "POPCAT"),
                 tok_included(WSOL, "Wrapped SOL", "SOL")],
}

def token_info(addr, name, sym, cg_id, price, fdv, mcap, reserve, vol24, gt, cats, supply, decimals=6):
    return {"data": {"id": f"solana_{addr}", "type": "token", "attributes": {
        "address": addr, "name": name, "symbol": sym, "decimals": decimals,
        "image_url": None, "coingecko_coin_id": cg_id,
        "total_supply": str(supply * (10 ** decimals)), "normalized_total_supply": str(supply),
        "price_usd": str(price), "fdv_usd": str(fdv), "total_reserve_in_usd": str(reserve),
        "volume_usd": {"h24": str(vol24)}, "market_cap_usd": str(mcap) if mcap else None,
        "gt_score": gt, "gt_score_details": {"info": 80, "pool": 75, "transactions": 70, "holders": 65, "creation": 60},
        "categories": cats, "websites": [], "description": f"Demo fixture token info for {name}.",
        "discord_url": None, "telegram_handle": None, "twitter_handle": None}}}

tokens = {
    BONK: token_info(BONK, "Bonk", "BONK", "bonk", 0.00002184, 1_930_000_000, 1_930_000_000, 9_640_000, 42_000_000, 88.4, ["meme-token"], 88_000_000_000_000, 5),
    WIF: token_info(WIF, "dogwifhat", "WIF", "dogwifcoin", 1.284, 1_284_000_000, 1_284_000_000, 11_200_000, 38_500_000, 86.1, ["meme-token"], 998_900_000),
    JUP: token_info(JUP, "Jupiter", "JUP", "jupiter-exchange-solana", 0.512, 6_900_000_000, 1_640_000_000, 14_800_000, 24_600_000, 91.2, ["decentralized-finance-defi"], 13_500_000_000),
    POPCAT: token_info(POPCAT, "Popcat", "POPCAT", "popcat", 0.8421, 824_000_000, 824_000_000, 4_820_000, 18_400_000, 79.6, ["meme-token"], 979_900_000, 9),
    SOLAR: token_info(SOLAR, "Solar Protocol", "SOLAR", None, 0.004182, 4_182_000, 3_940_000, 184_000, 612_000, 62.3, ["decentralized-finance-defi"], 1_000_000_000),
    MOONCAT: token_info(MOONCAT, "MoonCat", "MOONCAT", None, 0.000000913, 913_000, None, 6_820, 41_000, 18.9, ["meme-token"], 1_000_000_000_000),
    GOLDX: token_info(GOLDX, "GoldX Tokenized", "GOLDX", None, 2684.50, 26_845_000, 26_845_000, 96_000, 88_000, 55.4, ["tokenized-assets"], 10_000),
    USDC: token_info(USDC, "USD Coin", "USDC", "usd-coin", 1.0, 44_000_000_000, 44_000_000_000, 900_000_000, 8_500_000_000, 95.0, ["stablecoins"], 44_000_000_000),
}

def holders(pcts):
    addrs = ["Hod1er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod2er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod3er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod4er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod5er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod6er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod7er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod8er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod9er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "HodAer9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx"]
    return {"data": [{"id": f"solana_{a}", "type": "token_holder",
                      "attributes": {"address": check_addr(a), "amount": str(round(p * 100000, 2)), "percentage": str(p)}}
                     for a, p in zip(addrs, pcts)]}

top_holders = {
    BONK: holders([4.1, 3.2, 2.8, 2.1, 1.9, 1.6, 1.4, 1.2, 1.1, 1.0]),
    WIF: holders([5.4, 3.9, 3.1, 2.6, 2.2, 1.8, 1.5, 1.3, 1.2, 1.1]),
    JUP: holders([6.2, 4.4, 3.6, 2.9, 2.4, 2.0, 1.7, 1.5, 1.3, 1.2]),
    POPCAT: holders([7.8, 5.1, 4.2, 3.3, 2.7, 2.1, 1.8, 1.5, 1.3, 1.2]),
    SOLAR: holders([6.4, 4.2, 3.5, 2.8, 2.2, 1.9, 1.6, 1.4, 1.2, 1.1]),
    MOONCAT: holders([28.5, 14.2, 9.6, 6.8, 4.4, 3.1, 2.2, 1.4, 0.9, 0.6]),
    GOLDX: holders([12.0, 8.4, 6.1, 4.8, 3.9, 3.0, 2.4, 1.9, 1.5, 1.2]),
}

categories = [
    {"id": "meme-token", "name": "Meme", "market_cap": 58_400_000_000, "market_cap_change_24h": 9.84,
     "content": "Meme coins", "top_3_coins": ["https://assets.coingecko.com/coins/images/1/thumb/dogecoin.png"],
     "volume_24h": 8_940_000_000, "updated_at": "2026-12-11T07:00:00Z"},
    {"id": "decentralized-finance-defi", "name": "DeFi", "market_cap": 112_000_000_000, "market_cap_change_24h": 2.31,
     "content": "Decentralized finance", "top_3_coins": [], "volume_24h": 9_120_000_000, "updated_at": "2026-12-11T07:00:00Z"},
    {"id": "tokenized-assets", "name": "Tokenized Assets", "market_cap": 24_600_000_000, "market_cap_change_24h": 0.62,
     "content": "Tokenized real-world assets", "top_3_coins": [], "volume_24h": 1_840_000_000, "updated_at": "2026-12-11T07:00:00Z"},
    {"id": "solana-ecosystem", "name": "Solana Ecosystem", "market_cap": 148_000_000_000, "market_cap_change_24h": 4.05,
     "content": "Solana ecosystem", "top_3_coins": [], "volume_24h": 11_300_000_000, "updated_at": "2026-12-11T07:00:00Z"},
]

simple_price = {
    "solana": {"usd": 187.42, "usd_24h_change": 3.84},
    "bonk": {"usd": 0.00002184, "usd_24h_change": 6.4},
    "dogwifcoin": {"usd": 1.284, "usd_24h_change": -3.2},
    "jupiter-exchange-solana": {"usd": 0.512, "usd_24h_change": 2.1},
    "popcat": {"usd": 0.8421, "usd_24h_change": 64.8},
}

token_price = {BONK.lower(): {"usd": 0.00002184}, JUP.lower(): {"usd": 0.512},
               SOLAR.lower(): {"usd": 0.004182}, USDC.lower(): {"usd": 1.0}}

def mint_info(authority, freeze, supply_ui, decimals):
    return {"jsonrpc": "2.0", "result": {"context": {"slot": 312_450_000}, "value": {
        "data": {"program": "spl-token", "parsed": {"type": "mint", "info": {
            "decimals": decimals, "freezeAuthority": freeze, "isInitialized": True,
            "mintAuthority": authority, "supply": str(supply_ui * (10 ** decimals))}}, "space": 82},
        "executable": False, "lamports": 1461600, "owner": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        "rentEpoch": 18446744073709551615}}, "id": 1}

DEV = check_addr("DevWa11et9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUv")
mint_infos = {
    BONK: mint_info(None, None, 88_000_000_000_000, 5),
    WIF: mint_info(None, None, 998_900_000, 6),
    JUP: mint_info(None, None, 13_500_000_000, 6),
    POPCAT: mint_info(None, None, 979_900_000, 9),
    SOLAR: mint_info(None, None, 1_000_000_000, 6),
    MOONCAT: mint_info(DEV, DEV, 1_000_000_000_000, 6),
    GOLDX: mint_info(DEV, None, 10_000, 6),
}

def largest(pcts, supply_ui, decimals=6):
    addrs = ["Hod1er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod2er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod3er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx", "Hod4er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx",
             "Hod5er9xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUvWx"]
    return {"jsonrpc": "2.0", "result": {"context": {"slot": 312_450_000}, "value": [
        {"address": check_addr(a), "amount": str(int(supply_ui * p / 100 * (10 ** decimals))),
         "decimals": decimals, "uiAmount": supply_ui * p / 100, "uiAmountString": str(supply_ui * p / 100)}
        for a, p in zip(addrs, pcts[:5])]}, "id": 1}

largest_accounts = {
    BONK: largest([4.1, 3.2, 2.8, 2.1, 1.9], 88_000_000_000_000, 5),
    SOLAR: largest([6.4, 4.2, 3.5, 2.8, 2.2], 1_000_000_000),
    MOONCAT: largest([28.5, 14.2, 9.6, 6.8, 4.4], 1_000_000_000_000),
}

wallet_rpc = {
    "walletAddress": DEMO_WALLET,
    "getBalance": {"jsonrpc": "2.0", "result": {"context": {"slot": 312_450_000}, "value": 12_400_000_000}, "id": 1},
    "getTokenAccountsByOwner": {"jsonrpc": "2.0", "result": {"context": {"slot": 312_450_000}, "value": [
        {"pubkey": check_addr("TokAcct19xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUv"), "account": {"data": {"program": "spl-token", "parsed": {"type": "account", "info": {
            "mint": BONK, "owner": DEMO_WALLET, "tokenAmount": {"amount": "5000000000000", "decimals": 5, "uiAmount": 50_000_000, "uiAmountString": "50000000"}}}}}},
        {"pubkey": check_addr("TokAcct29xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUv"), "account": {"data": {"program": "spl-token", "parsed": {"type": "account", "info": {
            "mint": JUP, "owner": DEMO_WALLET, "tokenAmount": {"amount": "850000000", "decimals": 6, "uiAmount": 850, "uiAmountString": "850"}}}}}},
        {"pubkey": check_addr("TokAcct39xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUv"), "account": {"data": {"program": "spl-token", "parsed": {"type": "account", "info": {
            "mint": SOLAR, "owner": DEMO_WALLET, "tokenAmount": {"amount": "12000000000", "decimals": 6, "uiAmount": 12_000, "uiAmountString": "12000"}}}}}},
        {"pubkey": check_addr("TokAcct49xK2mPqWzRvTnB4cXdYeFhGjKmNpQrStUv"), "account": {"data": {"program": "spl-token", "parsed": {"type": "account", "info": {
            "mint": USDC, "owner": DEMO_WALLET, "tokenAmount": {"amount": "250000000", "decimals": 6, "uiAmount": 250, "uiAmountString": "250"}}}}}},
    ]}, "id": 1},
}

files = {
    "trending_pools.json": trending, "new_pools.json": new_pools, "megafilter.json": megafilter,
    "tokens.json": tokens, "top_holders.json": top_holders, "categories.json": categories,
    "simple_price.json": simple_price, "token_price.json": token_price,
    "solana_rpc.json": {"mintInfo": mint_infos, "largestAccounts": largest_accounts, "wallet": wallet_rpc},
    "meta.json": {"description": "Radar DEMO fixtures — recorded-shape responses for offline demo mode. Figures are illustrative demo data, not live market data.",
                  "recordedAt": "2026-12-11T07:30:00Z", "demoWallet": DEMO_WALLET},
}
for name, data in files.items():
    (OUT / name).write_text(json.dumps(data, indent=2))
    print("wrote", name)
print("demo wallet:", DEMO_WALLET)
