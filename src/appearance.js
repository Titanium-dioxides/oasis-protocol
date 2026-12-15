export const nameOK=name=>typeof name==='string'&&/^[\p{L}\p{N} _-]{1,18}$/u.test(name)&&name===name.trim();
export const colors=['#478477','#c1764c','#627cc2','#976696','#c9a041','#4f6770'];
export function validAppearance(v){
  return v===null||Boolean(v&&nameOK(v.name)&&colors.includes(v.tint)&&Object.keys(v).length===2);
}
