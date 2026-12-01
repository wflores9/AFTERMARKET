import {mkdirSync} from 'node:fs';
import {AccessStore} from './access.mjs';
let store;
try{
  process.umask(0o077);mkdirSync('data',{recursive:true,mode:0o700});
  store=new AccessStore('data/access.sqlite');
  const [cmd,id,plan]=process.argv.slice(2);
  if(cmd==='create'&&!plan){console.log('Account: '+store.create(id??'explorer'));}
  else if(cmd==='invite'&&id&&!plan){
    if(!process.stdout.isTTY)throw Error('Invitation must be issued to a private interactive terminal');
    console.log('Single-use invitation (15 minutes): '+store.invite(id));
  }else if(cmd==='plan'&&id&&plan){store.setPlan(id,plan);console.log('Plan updated.');}
  else if(cmd==='disable'&&id&&!plan){store.disable(id);console.log('Account disabled.');}
  else throw Error('Invalid command');
}catch{console.error('Access administration failed. Usage: access -- create [plan] | invite ACCOUNT | plan ACCOUNT PLAN | disable ACCOUNT');process.exitCode=1;}
finally{store?.close();}
