export function formatTimeDigits(raw: string, previous = "") {
  const digits=raw.replace(/\D/g,"").slice(0,4);
  if(digits.length<2)return digits;
  if(digits.length===2&&raw.length<previous.length)return digits;
  return `${digits.slice(0,2)}:${digits.slice(2)}`;
}
export function timeFrom12Hours(text:string,period:"am"|"pm") {
  if(text==="")return "";
  if(!/^(?:0[1-9]|1[0-2]):[0-5]\d$/.test(text))return `incomplete:${text}`;
  const hour=Number(text.slice(0,2))%12+(period==="pm"?12:0);
  return `${String(hour).padStart(2,"0")}:${text.slice(3)}`;
}
export function timeForDisplay(value:string,format:"12"|"24"):{text:string;period:"am"|"pm"|"end"} {
  if(format==="24")return {text:value.startsWith("incomplete:")?value.slice(11):value,period:"am"};
  if(value==="24:00")return {text:"12:00",period:"end"};
  if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))return {text:value.startsWith("incomplete:")?value.slice(11):value,period:"am"};
  const hour=Number(value.slice(0,2));
  return {text:`${String(hour%12||12).padStart(2,"0")}:${value.slice(3)}`,period:hour>=12?"pm":"am"};
}
