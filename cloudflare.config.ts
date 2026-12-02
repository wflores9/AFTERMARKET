// Inactive deployment candidate. Do not deploy before release authorization.
import {defineConfig,bindings} from "cf/config";
export default defineConfig({
 worker:{
  name:"aftermarket-research",
  entrypoint:"./edge/worker.mjs",
  compatibilityDate:"2026-11-26",
  compatibilityFlags:["nodejs_compat"],
  assets:{runWorkerFirst:true},
  env:{ASSETS:bindings.assets(),AM_PREVIEW_AUTHORIZED:bindings.text("no"),AM_DATASET_MODE:bindings.text("disabled"),AM_OBSERVED_DATA_AUTHORIZED:bindings.text("no"),AM_REDISTRIBUTION_AUTHORIZED:bindings.text("no"),AM_PRIVATE_RESEARCH_AUTHORIZED:bindings.text("no"),AM_HYPERDRIVE_ORIGIN_VERIFIED:bindings.text("no")}
 }
});
