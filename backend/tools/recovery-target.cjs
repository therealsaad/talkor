function assertRecoveryTarget(uri,setName){
 const u=new URL(uri);
 if(u.protocol!=='mongodb:'||u.hostname!=='127.0.0.1'||u.port!=='27193'||setName!=='talkora-recovery-only')throw Error('Recovery target rejected: dedicated loopback recovery replica set required');
 return true;
}
module.exports={assertRecoveryTarget};
