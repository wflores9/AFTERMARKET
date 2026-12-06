// Local builds default to disabled. Activation and deployment are separate actions.
import {defineConfig,bindings} from "cf/config";

const profile=process.env.AM_BUILD_PROFILE??"disabled";
const privateScopes={
  "solana-staging":"solana-competition",
  "coingecko-staging":"coingecko-hackathon"
};
if(!["disabled","public-demo",...Object.keys(privateScopes)].includes(profile))throw Error("Invalid Worker build profile");
const demo=profile==="public-demo";
const scope=privateScopes[profile];
const id=process.env.AM_STAGE_HYPERDRIVE_ID;
if(scope&&id&&!/^[0-9a-f]{32}$/.test(id))throw Error("Invalid staging Hyperdrive ID");

export default defineConfig({
 worker:{
  name:profile==="disabled"?"aftermarket-research":"aftermarket-"+profile,
  entrypoint:"./edge/worker.mjs",
  compatibilityDate:"2026-11-26",
  compatibilityFlags:["nodejs_compat"],
  assets:{runWorkerFirst:true},
  env:{
   ASSETS:bindings.assets(),
   AM_PREVIEW_AUTHORIZED:bindings.text(demo?"yes":"no"),
   AM_DATASET_MODE:bindings.text(demo?"synthetic-demo":"disabled"),
   AM_PUBLIC_DEMO_ONLY:bindings.text(demo?"yes":"no"),
   AM_OBSERVED_DATA_AUTHORIZED:bindings.text("no"),
   AM_REDISTRIBUTION_AUTHORIZED:bindings.text("no"),
   AM_PRIVATE_RESEARCH_AUTHORIZED:bindings.text("no"),
   AM_HYPERDRIVE_ORIGIN_VERIFIED:bindings.text("no"),
   AM_DERIVATIVES_RESEARCH_AUTHORIZED:bindings.text("no"),
   ...(demo?{DEMO_LIMIT:bindings.rateLimit({namespace:"5101",simple:{limit:60,period:60}})}:{}),
   ...(scope?{
    AM_COMPETITION:bindings.text(scope),
    AM_RETENTION_POLICY:bindings.secret(),
    AM_RESEARCH_TOKEN:bindings.secret(),
    RESEARCH_LIMIT:bindings.rateLimit({namespace:scope==="solana-competition"?"5102":"5103",simple:{limit:30,period:60}}),
    ...(id?{MARKET_READ:bindings.hyperdrive({id})}:{})
   }:{})
  }
 }
});
