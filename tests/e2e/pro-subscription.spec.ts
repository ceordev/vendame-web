import {test,expect} from '@playwright/test';
const backend='http://127.0.0.1:3200';
const payment={id:'55555555-5555-4555-8555-555555555555',amount:59,status:'pending',environment:'production',expires_at:'2026-12-10T04:00:00Z',qr_image:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII='};
test('Pro offer creates QR and shows verified receipt; reopen resumes payment',async({page,request})=>{
  await request.post(`${backend}/__control`,{data:{}});
  let current:Record<string,unknown>|null=null,creates=0;
  await page.route(`${backend}/rest/v1/rpc/get_my_pro_offer`,r=>r.fulfill({json:{can_subscribe:true,plan:{id:'plan-fixture',name:'Véndame Pro',price:59,product_limit:100},subscription:null}}));
  await page.route(`${backend}/rest/v1/rpc/get_my_subscription_payment`,r=>r.fulfill({json:current}));
  await page.route(`${backend}/functions/v1/bnb-subscription`,r=>{
    const body=r.request().postDataJSON();
    if(body.action==='create'){creates++;current=payment;}else current={...payment,status:'paid',voucher_id:'BNB-TEST-RECEIPT',period_start:'2026-12-09T04:00:00Z',period_end:'2027-01-09T04:00:00Z'};
    return r.fulfill({json:{payment:current}});
  });
  await page.goto('/cuenta');await page.getByLabel('Correo electrónico',{exact:true}).fill('persona@example.test');await page.getByLabel('Contraseña',{exact:true}).fill('Password123');await page.getByRole('button',{name:'Ingresar a Vendame',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Hola, Persona'})).toBeVisible();
  await page.getByRole('link',{name:'Contratar Véndame Pro'}).click();
  await expect(page.getByText('Hasta 100 productos activos')).toBeVisible();
  await page.getByRole('button',{name:'Suscribirse · pagar por QR'}).click();
  await expect(page.getByRole('img',{name:'QR BNB para pagar la suscripción Pro'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Descargar QR'})).toHaveAttribute('download',`vendame-pro-${payment.id}.png`);
  await page.reload();await expect(page.getByRole('img',{name:'QR BNB para pagar la suscripción Pro'})).toBeVisible();expect(creates).toBe(1);
  await page.getByRole('button',{name:'Ya pagué · verificar'}).click();
  await expect(page.getByRole('heading',{name:'Pago confirmado · Pro activo'})).toBeVisible();
  await expect(page.getByText('Comprobante BNB: BNB-TEST-RECEIPT')).toBeVisible();
});
