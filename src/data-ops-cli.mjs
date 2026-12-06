import {readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {retention,retentionMaintenance} from './retention.mjs';
import {createBackup,readManifest,verifyRestore} from './recovery.mjs';
import {purgeSqlite} from './sqlite-retention.mjs';
import {openPostgres} from './postgres-runtime.mjs';
import {migrateConfigured} from './migrate-postgres.mjs';

const env=process.env;
process.umask(0o077);
try {
  const [command,kind,arg]=process.argv.slice(2);
  const root=env.AM_BACKUP_DIR;
  const key=env.AM_BACKUP_HMAC_KEY;
  const sqlite='data/market.sqlite';
  if(command==='migrate')await migrateConfigured(env);
  else if(command==='backup'&&env.AM_PROTECTED_BACKUP_STORAGE==='yes'){
    const source=kind==='sqlite'?sqlite:env.AM_POSTGRES_BACKUP_URL;
    const rights=retention(env,'backup');
    console.log(await createBackup({kind,root,source,key,rights}));
  }else if(command==='verify-restore'&&arg===undefined&&/^(sqlite|postgres)-[A-Za-z0-9]{6}$/.test(kind??'')&&env.AM_PROTECTED_BACKUP_STORAGE==='yes'){
    const rights=retention(env,'backup');
    console.log(JSON.stringify(await verifyRestore({bundle:join(root,kind),key,rights})));
  }else if(command==='expire'&&env.AM_RETENTION_MAINTENANCE_AUTHORIZED==='yes'){
    const now=Date.now();
    const rights=retentionMaintenance(env,now);
    const {scope,oldest}=rights;
    if(kind==='sqlite')purgeSqlite(sqlite,{scope,oldest,now});
    else if(kind==='postgres'){
      const pool=await openPostgres(env.AM_POSTGRES_MAINTENANCE_URL,{direct:true});
      try{await pool.query('SELECT aftermarket.purge_dataset($1,$2::timestamptz)',[scope,new Date(oldest).toISOString()]);}
      finally{await pool.end();}
    }else if(kind==='backups'&&env.AM_PROTECTED_BACKUP_STORAGE==='yes'){
      for(const entry of await readdir(root,{withFileTypes:true})){
        if(!entry.isDirectory()||!/^(sqlite|postgres)-[A-Za-z0-9]{6}$/.test(entry.name))continue;
        const bundle=join(root,entry.name);
        const m=await readManifest(bundle,key);
        if(m.scope!==scope)throw Error('Separate backup directories required');
        if(rights.expiresAt<=now||m.approval!==rights.approval||m.expires<=now||
            m.facts.oldest!==null&&m.facts.oldest<oldest)await rm(bundle,{recursive:true});
      }
    }else throw Error('Invalid maintenance target');
  }else throw Error('Operation unauthorized');
} catch {
  console.error('Data operation stopped. No connection details or payloads logged. Inspect isolated recovery storage if restoration could not finish.');
  process.exitCode=1;
}
