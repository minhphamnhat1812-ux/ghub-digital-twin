const issuer = 'https://token.actions.githubusercontent.com';
const decode = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
export async function verifyBackupOIDC(token, env, fetcher=fetch) {
  try {
    if (!env.BACKUP_OIDC_REPOSITORY || typeof token !== 'string' || token.length > 16000) return false;
    const [h,p,s,...rest]=token.split('.'); if(rest.length || !s) return false;
    const header=JSON.parse(new TextDecoder().decode(decode(h))), claims=JSON.parse(new TextDecoder().decode(decode(p)));
    const now=Date.now()/1000;
    if(header.alg!=='RS256' || claims.iss!==issuer || claims.aud!=='bando-backup' || !Number.isFinite(claims.exp) || claims.exp<=now || claims.exp>now+900 || !Number.isFinite(claims.nbf) || claims.nbf>now+30 || claims.repository!==env.BACKUP_OIDC_REPOSITORY || String(claims.repository_id)!==env.BACKUP_OIDC_REPOSITORY_ID || claims.ref!=='refs/heads/main' || claims.workflow_ref!==env.BACKUP_OIDC_REPOSITORY+'/.github/workflows/bando-operations.yml@refs/heads/main') return false;
    const response=await fetcher(issuer+'/.well-known/jwks',{signal:AbortSignal.timeout(5000)});
    if(!response.ok) return false;
    const reader=response.body.getReader(), chunks=[];let total=0;
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>65536){await reader.cancel();return false;}chunks.push(value);}
    const buffer=new Uint8Array(total);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}
    const keys=JSON.parse(new TextDecoder().decode(buffer)).keys;
    const jwk=keys.find(key=>key.kid===header.kid&&key.kty==='RSA'); if(!jwk)return false;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),new TextEncoder().encode(h+'.'+p));
  } catch {return false;}
}
