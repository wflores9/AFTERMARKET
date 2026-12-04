import {lstatSync,statfsSync} from 'node:fs';
import {join} from 'node:path';

export function assertCollectorCapacity(directory,{maxBytes,minFreeBytes}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1048576||
     !Number.isSafeInteger(minFreeBytes)||minFreeBytes<1048576)throw Error('Invalid collector disk limits');
  const root=lstatSync(directory);
  if(!root.isDirectory()||(root.mode&0o077)!==0)throw Error('Collector data directory must be private');
  let used=0;
  for(const leaf of ['market.sqlite','market.sqlite-wal','market.sqlite-shm','market.sqlite-journal']){
    try {
      const file=lstatSync(join(directory,leaf));
      if(!file.isFile()||file.nlink!==1||(file.mode&0o077)!==0)throw Error('Unsafe collector storage file');
      used+=file.size;
    }catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const fs=statfsSync(directory,{bigint:true});
  if(used>=maxBytes||fs.bavail*fs.bsize<BigInt(minFreeBytes))throw Error('Collector storage budget exhausted');
  return {used,maxBytes,minFreeBytes};
}
