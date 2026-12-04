'use strict';
// Call from the existing backend using a separately authorized read-only login.
async function connectPolaris(sql) {
 const {POLARIS_HOST,POLARIS_PORT='1433',POLARIS_DATABASE='Polaris',POLARIS_USER,POLARIS_PASSWORD}=process.env;
 if(!POLARIS_HOST||!POLARIS_USER||!POLARIS_PASSWORD||POLARIS_USER.trim().toLowerCase()==='sa')throw Error('Configure an authorized read-only Polaris account; sa is not allowed');
 if(POLARIS_DATABASE!=='Polaris')throw Error('Unexpected database');
 const port=Number(POLARIS_PORT);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid SQL port');
 return new sql.ConnectionPool({server:POLARIS_HOST,port,database:POLARIS_DATABASE,user:POLARIS_USER,password:POLARIS_PASSWORD,connectionTimeout:10000,requestTimeout:20000,pool:{min:0,max:3,idleTimeoutMillis:30000},options:{encrypt:true,trustServerCertificate:false}}).connect();
}
module.exports={connectPolaris};
