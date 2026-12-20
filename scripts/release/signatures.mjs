import assert from 'node:assert/strict'
import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto'

export function publicKeys(raw) {
  const pins=JSON.parse(raw)
  const keys={}
  for(const role of ['candidate','stable']) {
    const x=pins[role]
    assert(typeof x==='string' && Buffer.from(x,'base64url').length===32 &&
      Buffer.from(x,'base64url').toString('base64url')===x,'Configure the pinned '+role+' Ed25519 key')
    keys[role]=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x},format:'jwk'})
  }
  assert(!keys.candidate.equals(keys.stable),'Separate candidate and stable keys required')
  return keys
}

export function signer(key,pem,role) {
  let privateKey
  try {
    privateKey=createPrivateKey({key:pem,format:'pem',type:'pkcs8'})
  } catch {
    assert.fail('Configure the protected '+role+' Ed25519 signing key')
  }
  assert(privateKey.asymmetricKeyType==='ed25519' && createPublicKey(privateKey).equals(key),
    'Wrong '+role+' signing key. Check protected environment')
  return bytes=>sign(null,bytes,privateKey).toString('base64')
}

export function authenticate(key,bytes,signature,role,name) {
  const raw=Buffer.from(signature.toString(),'base64')
  assert(raw.length===64 && raw.toString('base64')===signature.toString() && verify(null,bytes,key,raw),
    'Invalid '+role+' signature for '+name+'. Restore authenticated release metadata')
}
