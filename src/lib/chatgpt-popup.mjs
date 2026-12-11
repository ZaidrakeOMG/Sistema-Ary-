// Browser screen coordinates are CSS pixels; browser chrome is estimated.
export function popupGeometry({x,y,outerWidth,outerHeight,innerWidth,innerHeight,rect}){
 const side=Math.max(0,(outerWidth-innerWidth)/2);
 const chromeTop=Math.max(0,outerHeight-innerHeight-side);
 const l=Math.max(0,rect.left),t=Math.max(0,rect.top);
 const r=Math.min(innerWidth,rect.right),b=Math.min(innerHeight,rect.bottom);
 return {left:Math.round(x+side+l),top:Math.round(y+chromeTop+t),width:Math.max(320,Math.floor(r-l-12)),height:Math.max(240,Math.floor(b-t-80))};
}
