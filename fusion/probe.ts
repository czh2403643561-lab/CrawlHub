import {extractProductSnapshot} from './extractor'
import {reviewReason} from './filter'
export async function check(){
 const s=await extractProductSnapshot(false)
 return {id:s.offer_id,main:s.assets.main.length,detail:s.assets.detail.map(a=>[a.width,a.height,reviewReason(a)]),warnings:s.warnings,sku:s.sku.length,video:s.assets.video.length}
}
