const image=document.getElementById('mainPhoto');
const buttons=document.querySelectorAll('[data-photo]');
for(const button of buttons) button.addEventListener('click',()=>{
  image.src=button.dataset.photo;
  image.alt=document.querySelector('h1').textContent+', '+button.textContent;
  for(const other of buttons) other.setAttribute('aria-pressed',String(button===other));
});
document.getElementById('buy')?.addEventListener('click',()=>{
  sessionStorage.setItem('ac_add_piece',document.body.dataset.id);
  location.assign('/#cart');
});
