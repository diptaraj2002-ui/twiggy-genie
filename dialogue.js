// Only normalise wording here. A request to confirm a purchase is handled separately.
export function normalizeRequest(text){
 return text.toLowerCase().trim().replace(/[.!?]+$/,'')
  .replace(/^(?:please |can you |could you |would you |hey genie[, ]+|genie[, ]+)+/,'')
  .replace(/\b(?:ke neeche|se kam|ke niche)\b/g,'ke andar')
  .replace(/\b(?:aadhe ghante|half an hour|half hour)\b/g,'30 minutes')
  .replace(/\b(?:non vegetarian|non-vegetarian)\b/g,'nonveg')
  .replace(/\b(?:bina|except|excluding)\b/g,'without')
  .replace(/\b(?:moongfali|mungfali|peanut butter)\b/g,'peanut')
  .replace(/\b(?:meetha|mithai)\b/g,'dessert')
  .replace(/\b(?:pehla|pehli)\b/g,'first')
  .replace(/\b(?:doosra|dusra|doosri)\b/g,'second')
  .replace(/\b(?:teesra|tisra)\b/g,'third')
  .replace(/\b(?:aur dikhao|more like (?:this|these)|something else|other options)\b/g,'show more')
  .replace(/\b(?:sasta|sasti|less expensive|more affordable)\b/g,'cheaper')
  .replace(/\b(?:jaldi|quickest|soonest)\b/g,'fastest')
  .replace(/\b(?:dono|do) (?:kar do|kardo)\b/g,'make it two')
  .replace(/\b(?:make that|change it to) a pair\b/g,'make it two')
  .replace(/\b(?:what is|what's) in (?:my |the )?(?:bag|cart)\b/g,'view cart')
  .replace(/^(?:empty|clear) (?:my |the )?(?:bag|cart)$/,'clear cart')
  .replace(/\s+/g,' ')
}

export function followUp(t,context){
 const more=/^(?:show |give me |any )?(?:more|next|other|another|different)\b/.test(t)
 const cheaper=/\bcheaper\b/.test(t)
 const quicker=/\bfaster\b/.test(t)
 const byPrice=/\b(?:cheapest|lowest price|least expensive)\b/.test(t)
 const byTime=/\b(?:fastest|quickest)\b/.test(t)
 const byRating=/\b(?:highest rated|best rated|top rated)\b/.test(t)
 const refines=/^(?:and |but |instead|under |below |within |only |without |no |less spicy|not spicy|make it mild|make it spicy|for (two|three|four|\d+)|in \d+ min)/.test(t)
 const continues=Boolean(context.filters&&(refines||more||cheaper||quicker||byPrice||byTime||byRating))
 return {continues,more,cheaper,quicker,byPrice,byTime,byRating}
}

