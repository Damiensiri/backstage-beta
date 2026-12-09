(function(){
document.querySelector('meta[name="viewport"]').content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover";
const byId=id=>document.getElementById(id),status=byId("connectionStatus"),ordersList=byId("ordersList"),productsList=byId("productsList"),productForm=byId("productForm");
let products=[],orders=[],users=[],cardProduct=null,activeCategory="services",orderTab="active",productState="active",draggedId="",pendingImageBlob=null,manualItems=[];
const apiBase=(localStorage.getItem("notifications_beta_api_url")||"https://ecurie-notifications-beta.damiensiri-pro.workers.dev").replace(/\/$/,""),adminToken=localStorage.getItem("notifications_beta_admin_token")||"";
const labels={pending:"En attente",validated:"Validée",refused:"Refusée",ready:"Prête",completed:"Terminée",cancelled:"Annulée"};
const processedStatuses=new Set(["completed","cancelled","refused"]);
const esc=value=>String(value??"").replace(/[&<>'"]/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[char]);
const money=value=>Number(value).toLocaleString("fr-FR",{maximumFractionDigits:2})+" €";
async function api(path,options={}){if(!adminToken)throw new Error("Configurez la connexion dans Paramètres");const response=await fetch(apiBase+path,{...options,headers:{authorization:"Bearer "+adminToken,...(options.body?{"content-type":"application/json"}:{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||`Erreur ${response.status}`);return data}
function setStatus(message,type=""){status.textContent=message;status.className="status"+(type?" "+type:"")}
function isProcessedOrder(order){return Boolean(order.billed)||processedStatuses.has(order.status)}
function visibleOrders(){return orders.filter(order=>orderTab==="processed"?isProcessedOrder(order):!isProcessedOrder(order))}
function renderOrders(){const visible=visibleOrders();ordersList.innerHTML=visible.length?visible.map(order=>`<article class="order-admin ${isProcessedOrder(order)?'is-processed':''}" data-order="${order.id}"><div class="order-head"><div><strong>#${esc(order.publicId)} · ${esc(order.customer.firstName)} ${esc(order.customer.lastName)}</strong><small>${new Date(order.createdAt).toLocaleString("fr-FR")} · ${esc(order.source)} · ${labels[order.status]||esc(order.status)}</small></div><b>${money(order.total)}</b></div><div class="order-items">${order.items.map(item=>`${esc(item.name)} × ${item.quantity} — ${money(item.lineTotal)}`).join("<br>")}</div><div class="order-controls"><select data-status>${Object.entries(labels).map(([value,label])=>`<option value="${value}" ${order.status===value?'selected':''}>${label}</option>`).join("")}</select><input data-comment maxlength="500" placeholder="Commentaire client" value="${esc(order.comment)}"><label class="billed-check"><input data-billed type="checkbox" ${order.billed?'checked':''}> Facturé</label><button data-save>Enregistrer</button></div></article>`).join(""):`<p class="empty">Aucune commande ${orderTab==="processed"?"traitée":"à traiter"}.</p>`;ordersList.querySelectorAll("[data-save]").forEach(button=>button.onclick=()=>saveOrder(button.closest("[data-order]")))}
function categoryProducts(){return products.filter(product=>product.category===activeCategory&&Boolean(product.active)===(productState==="active")).sort((a,b)=>a.position-b.position)}
function activeProductsForManual(){return products.filter(product=>product.active&&["services","soins","laverie"].includes(product.category)).sort((a,b)=>a.category.localeCompare(b.category)||a.position-b.position)}
function renderProducts(){const cards=activeCategory==="cards";document.querySelector(".product-state-tabs").hidden=cards;if(cards){productsList.innerHTML="";return}const visible=categoryProducts();productsList.innerHTML=visible.length?visible.map(product=>`<article class="product-row ${product.active?'':'is-inactive'}" ${product.active?'draggable="true"':''} data-product="${esc(product.id)}"><span class="drag-handle" title="Glisser pour déplacer">⋮⋮</span><img src="${esc(product.image)}" alt=""><div><strong>${product.featured?'📌 ':''}${esc(product.name)}</strong><small>${money(product.price)}${product.featured?' · Article mis en avant':''}${product.active?'':' · Désactivé'}</small></div><div class="product-actions"><button class="secondary" data-edit="${esc(product.id)}">Modifier</button><button class="danger" data-delete="${esc(product.id)}">Supprimer</button></div></article>`).join(""):`<p class="empty">Aucun article ${productState==="active"?"actif":"désactivé"} sur cette page.</p>`;productsList.querySelectorAll("[data-edit]").forEach(button=>button.onclick=()=>editProduct(button.dataset.edit));productsList.querySelectorAll("[data-delete]").forEach(button=>button.onclick=()=>deleteProduct(button.dataset.delete));if(productState==="active")bindDragAndDrop()}
function bindDragAndDrop(){productsList.querySelectorAll("[data-product]").forEach(row=>{row.ondragstart=event=>{draggedId=row.dataset.product;row.classList.add("is-dragging");event.dataTransfer.effectAllowed="move"};row.ondragend=()=>{draggedId="";row.classList.remove("is-dragging");productsList.querySelectorAll(".drag-over").forEach(item=>item.classList.remove("drag-over"))};row.ondragover=event=>{event.preventDefault();if(draggedId&&draggedId!==row.dataset.product)row.classList.add("drag-over")};row.ondragleave=()=>row.classList.remove("drag-over");row.ondrop=async event=>{event.preventDefault();row.classList.remove("drag-over");if(!draggedId||draggedId===row.dataset.product)return;const ids=categoryProducts().map(product=>product.id),from=ids.indexOf(draggedId),to=ids.indexOf(row.dataset.product);ids.splice(to,0,ids.splice(from,1)[0]);await saveOrderOfProducts(ids)}})}
async function saveOrderOfProducts(ids){try{await api("/api/admin/catalog/reorder",{method:"POST",body:JSON.stringify({category:activeCategory,ids})});ids.forEach((id,index)=>{const product=products.find(item=>item.id===id);if(product)product.position=index+1});renderProducts();setStatus("Ordre des articles enregistré.","success")}catch(error){setStatus(error.message,"error");await load()}}
function showProductForm(product=null){productForm.hidden=false;pendingImageBlob=null;byId("productId").value=product?.id||"";byId("productCategory").value=product?.category||activeCategory;byId("productCategory").disabled=Boolean(product);byId("productName").value=product?.name||"";byId("productPrice").value=product?.price??"";byId("productPosition").value=product?.position??(products.filter(item=>item.category===activeCategory).length+1);byId("productDescription").value=product?.description||"";byId("productImage").value=product?.image||"";byId("productBadge").value=product?.badge||"";byId("productFeatured").checked=Boolean(product?.featured);byId("productActive").checked=product?Boolean(product.active):true;const preview=byId("productImagePreview");preview.src=product?.image||"";preview.hidden=!product?.image;byId("productName").focus()}
function editProduct(id){showProductForm(products.find(product=>product.id===id))}
function hideProductForm(){productForm.hidden=true;productForm.reset();byId("productId").value="";byId("productCategory").disabled=false;pendingImageBlob=null;byId("productImagePreview").hidden=true}
async function compressImage(file){const image=new Image(),objectUrl=URL.createObjectURL(file);try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("Cette image ne peut pas être lue"));image.src=objectUrl});const max=1600,scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Compression impossible")),"image/webp",.82))}finally{URL.revokeObjectURL(objectUrl)}}
async function uploadImage(blob){const response=await fetch(apiBase+"/api/admin/catalog/image",{method:"POST",headers:{authorization:"Bearer "+adminToken,"content-type":blob.type||"image/webp"},body:blob});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Envoi de l’image impossible");return data.url}
byId("productImageFile").onchange=async event=>{const file=event.target.files?.[0];if(!file)return;setStatus("Préparation de l’image…");try{pendingImageBlob=await compressImage(file);const preview=byId("productImagePreview");preview.src=URL.createObjectURL(pendingImageBlob);preview.hidden=false;setStatus("Image prête à être envoyée.","success")}catch(error){pendingImageBlob=null;setStatus(error.message,"error")}};
productForm.onsubmit=async event=>{event.preventDefault();const id=byId("productId").value,category=byId("productCategory").value;try{if(pendingImageBlob){setStatus("Envoi de l’image…");byId("productImage").value=await uploadImage(pendingImageBlob)}const payload={category,name:byId("productName").value,price:Number(byId("productPrice").value),position:Number(byId("productPosition").value),description:byId("productDescription").value,image:byId("productImage").value,badge:byId("productBadge").value,featured:byId("productFeatured").checked,active:byId("productActive").checked};if(!id)payload.id=category.slice(0,2)+Date.now().toString(36);await api(id?`/api/admin/catalog/${id}`:"/api/admin/catalog",{method:id?"PUT":"POST",body:JSON.stringify(payload)});hideProductForm();setStatus("Article enregistré.","success");await load()}catch(error){setStatus(error.message,"error")}};
async function deleteProduct(id){if(!confirm("Supprimer cet article ? S’il appartient déjà à une commande, il sera simplement désactivé."))return;try{const result=await api(`/api/admin/catalog/${id}`,{method:"DELETE"});setStatus(result.archived?"Article utilisé dans l’historique : il a été désactivé.":"Article supprimé.","success");await load()}catch(error){setStatus(error.message,"error")}}
async function saveOrder(row){
  const button=row.querySelector("[data-save]");
  const previous=orders.find(order=>String(order.id)===row.dataset.order);
  button.disabled=true;
  try{
    const data=await api(`/api/admin/orders/${row.dataset.order}`,{method:"PATCH",body:JSON.stringify({
      status:row.querySelector("[data-status]").value,comment:row.querySelector("[data-comment]").value,
      billed:row.querySelector("[data-billed]").checked
    })});
    const credited=!previous?.cardCreditedAt&&data.order?.cardCreditedAt;
    const message=credited?`${data.order.manualCardUnits} mises créditées. La carte est dans « À facturer ».`:"Commande enregistrée.";
    await load();
    setStatus(data.email?.requested&&!data.email?.sent?message+" E-mail non confirmé.":message,"success");
  }catch(error){setStatus(error.message,"error")}
  finally{button.disabled=false}
}
function renderCardProduct(){const form=byId("cardProductForm"),cards=activeCategory==="cards";form.hidden=!cards;byId("newProductBtn").hidden=cards;byId("dragHelp").hidden=cards||productState!=="active";if(!cards)return;byId("cardProductName").value=cardProduct?.name||"Carte paddock";byId("cardProductUnits").value=cardProduct?.units||10;byId("cardProductPrice").value=cardProduct?.price??40;byId("cardProductDescription").value=cardProduct?.description||"";byId("cardProductActive").checked=cardProduct?cardProduct.active:true}
function renderManualSelectors(){byId("manualCustomer").innerHTML='<option value="">Choisir un client</option>'+users.filter(user=>user.status==="active"&&user.approvalStatus==="approved").map(user=>`<option value="${user.id}">${esc(user.lastName)} ${esc(user.firstName)} · ${esc(user.email)}</option>`).join("");byId("manualStatus").innerHTML=Object.entries(labels).map(([value,label])=>`<option value="${value}" ${value==="pending"?"selected":""}>${label}</option>`).join("");renderManualProductOptions();renderManualItems()}
function renderManualProductOptions(){
  const source=byId("manualSource").value;
  byId("manualSource").dataset.previous=source;
  const isCard=source==="paddock-card";
  const visible=isCard
    ? (cardProduct?.active?[{...cardProduct,id:"paddock-card",name:`${cardProduct.name} · ${cardProduct.units} mises`}]:[])
    : activeProductsForManual().filter(product=>source==="panier"||product.category===source);
  byId("manualProduct").innerHTML=visible.map(product=>`<option value="${esc(product.id)}">${esc(product.name)} · ${money(product.price)}</option>`).join("")||'<option value="">Aucun article actif</option>';
  byId("manualCardHelp").hidden=!isCard;
  byId("manualQuantity").disabled=isCard;
  byId("manualStatus").disabled=isCard;
  byId("manualBilled").disabled=isCard;
  if(isCard){byId("manualQuantity").value=1;byId("manualStatus").value="pending";byId("manualBilled").checked=false}
}
function renderManualItems(){const total=manualItems.reduce((sum,item)=>sum+item.price*item.quantity,0);byId("manualItems").innerHTML=manualItems.length?manualItems.map((item,index)=>`<div class="manual-item"><span>${esc(item.name)} × ${item.quantity}</span><strong>${money(item.price*item.quantity)}</strong><button type="button" data-remove-manual-item="${index}" aria-label="Retirer">×</button></div>`).join("")+`<div class="manual-total"><span>Total</span><strong>${money(total)}</strong></div>`:'<p class="empty">Aucun article ajouté.</p>';byId("manualItems").querySelectorAll("[data-remove-manual-item]").forEach(button=>button.onclick=()=>{manualItems.splice(Number(button.dataset.removeManualItem),1);renderManualItems()})}
function resetManualOrder(){manualItems=[];byId("manualOrderForm").reset();byId("manualQuantity").value=1;renderManualSelectors()}
byId("addManualItemBtn").onclick=()=>{
  const id=byId("manualProduct").value;
  if(id==="paddock-card"){
    if(cardProduct?.active)manualItems=[{productId:id,name:cardProduct.name,price:cardProduct.price,quantity:1}];
  }else{
    const quantity=Number(byId("manualQuantity").value);
    const product=products.find(item=>item.id===id&&item.active);
    if(!product||!Number.isInteger(quantity)||quantity<1||quantity>99)return;
    const existing=manualItems.find(item=>item.productId===id);
    if(existing)existing.quantity=Math.min(99,existing.quantity+quantity);
    else manualItems.push({productId:id,name:product.name,price:product.price,quantity});
  }
  renderManualItems();
};
byId("manualSource").onchange=()=>{
  const isCard=byId("manualSource").value==="paddock-card";
  if(manualItems.length&&isCard!==manualItems.some(item=>item.productId==="paddock-card")){
    if(!confirm("Changer de type de commande et retirer les articles ajoutés ?")){
      byId("manualSource").value=byId("manualSource").dataset.previous||"services";
      return;
    }
    manualItems=[];
    renderManualItems();
  }
  renderManualProductOptions();
};
byId("toggleManualOrderBtn").onclick=()=>{const form=byId("manualOrderForm");form.hidden=!form.hidden;if(!form.hidden)renderManualSelectors()};
byId("cancelManualOrderBtn").onclick=()=>{byId("manualOrderForm").hidden=true;resetManualOrder()};
byId("manualOrderForm").onsubmit=async event=>{
  event.preventDefault();
  const button=event.submitter;
  if(button?.disabled)return;
  if(button)button.disabled=true;
  try{
    const source=byId("manualSource").value;
    const payload={userId:Number(byId("manualCustomer").value),source:source==="paddock-card"?"panier":source,
      status:byId("manualStatus").value,comment:byId("manualComment").value,billed:byId("manualBilled").checked,
      sendEmail:byId("manualEmail").checked,items:manualItems.map(({productId,quantity})=>({productId,quantity}))};
    if(!payload.userId)throw new Error("Choisissez un client");
    if(!payload.items.length)throw new Error("Ajoutez au moins un article");
    const result=await api("/api/admin/orders",{method:"POST",body:JSON.stringify(payload)});
    byId("manualOrderForm").hidden=true;
    resetManualOrder();
    await load();
    const message=result.order?.manualCardUnits?"Commande de carte créée. Validez-la pour créditer le client.":"Commande créée.";
    setStatus(result.email?.requested&&!result.email?.sent?message+" E-mail non confirmé.":message,"success");
  }catch(error){setStatus(error.message,"error")}
  finally{if(button)button.disabled=false}
};
byId("cardProductForm").onsubmit=async event=>{event.preventDefault();try{await api("/api/admin/card-product",{method:"PUT",body:JSON.stringify({name:byId("cardProductName").value,units:Number(byId("cardProductUnits").value),price:Number(byId("cardProductPrice").value),description:byId("cardProductDescription").value,active:byId("cardProductActive").checked})});setStatus("Carte enregistrée.","success");await load()}catch(error){setStatus(error.message,"error")}};
async function load(){setStatus("Chargement…");try{const [orderData,catalogData,cardData,userData]=await Promise.all([api("/api/admin/orders"),api("/api/admin/catalog"),api("/api/admin/card-product"),api("/api/admin/users")]);orders=orderData.orders||[];products=catalogData.products||[];users=Array.isArray(userData)?userData:[];cardProduct=cardData.product;renderProducts();renderCardProduct();renderOrders();renderManualSelectors();setStatus("Catalogue et commandes D1 chargés.","success")}catch(error){setStatus(error.message,"error")}}
document.querySelectorAll("[data-order-tab]").forEach(button=>button.onclick=()=>{orderTab=button.dataset.orderTab;document.querySelectorAll("[data-order-tab]").forEach(tab=>tab.classList.toggle("is-active",tab===button));renderOrders()});
document.querySelectorAll("[data-product-state]").forEach(button=>button.onclick=()=>{productState=button.dataset.productState;document.querySelectorAll("[data-product-state]").forEach(tab=>tab.classList.toggle("is-active",tab===button));hideProductForm();renderProducts();renderCardProduct()});
document.querySelectorAll("[data-category-tab]").forEach(button=>button.onclick=()=>{activeCategory=button.dataset.categoryTab;document.querySelectorAll("[data-category-tab]").forEach(tab=>tab.classList.toggle("is-active",tab===button));hideProductForm();renderProducts();renderCardProduct()});
byId("refreshBtn").onclick=load;byId("newProductBtn").onclick=()=>showProductForm();byId("cancelProductBtn").onclick=hideProductForm;load()
})()
