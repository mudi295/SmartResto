const socket = io();
let allMenuItems = [];
let cart = [];

/* =========================
   1. FETCH MENU
========================= */
async function fetchMenu() {
    try {
        const response = await fetch('/api/menu');
        allMenuItems = await response.json();
        renderMenu(allMenuItems);
    } catch (error) {
        console.error("Gagal ambil menu:", error);
    }
}

/* =========================
   2. RENDER MENU
========================= */
function renderMenu(items) {
    const container = document.getElementById('menu-container');
    if (!container) return;

    if (items.length === 0) {
        container.innerHTML = `
            <p class="col-span-full text-center py-10 text-gray-500 italic">
                Menu tidak ditemukan...
            </p>`;
        return;
    }

    container.innerHTML = items.map(item => `
        <div class="glass rounded-[2rem] p-4 flex flex-col justify-between shadow-xl">
            <div class="relative h-40 w-full overflow-hidden rounded-2xl mb-4">
                <img src="${item.gambar}" class="w-full h-full object-cover" alt="${item.nama}">
                <div class="absolute top-2 right-2 bg-blue-600/80 px-3 py-1 rounded-full text-[10px] font-bold text-white">
                    ${item.kategori}
                </div>
            </div>
            <div>
                <h3 class="font-bold text-base mb-1 text-white">${item.nama}</h3>
                <p class="text-blue-400 font-black text-sm uppercase">
                    Rp ${item.harga.toLocaleString()}
                </p>
            </div>
            <button
                onclick="addToCart(${item.id}, '${item.nama}', ${item.harga})"
                class="mt-4 w-full py-3 rounded-xl bg-white/5 border border-white/10 hover:bg-blue-600 transition-all font-bold text-xs uppercase tracking-widest active:scale-95">
                + Tambah
            </button>
        </div>
    `).join('');
}

/* =========================
   3. CART LOGIC
========================= */
function addToCart(id, nama, harga) {
    const existing = cart.find(item => item.id === id);
    if (existing) existing.qty++;
    else cart.push({ id, nama, harga, qty: 1 });

    updateUI();

    Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `${nama} masuk keranjang`,
        showConfirmButton: false,
        timer: 1000,
        background: '#1e293b',
        color: '#fff'
    });
}

function updateUI() {
    const totalCount = cart.reduce((s, i) => s + i.qty, 0);
    const totalPrice = cart.reduce((s, i) => s + (i.harga * i.qty), 0);

    const cartCountEl = document.getElementById('cart-count');
    const totalPriceEl = document.getElementById('total-price');

    if (cartCountEl) cartCountEl.innerText = totalCount;
    if (totalPriceEl) totalPriceEl.innerText = `Rp ${totalPrice.toLocaleString()}`;
}

function changeQty(id, delta) {
    const item = cart.find(i => i.id === id);
    if (!item) return;

    item.qty += delta;
    if (item.qty <= 0) cart = cart.filter(i => i.id !== id);

    updateUI();
    renderCartItems();
}

function renderCartItems() {
    const list = document.getElementById('cart-items-list');
    if (!list) return;

    if (cart.length === 0) {
        list.innerHTML = `<p class="text-center text-gray-500 py-10">Keranjang kosong</p>`;
        return;
    }

    list.innerHTML = cart.map(item => `
        <div class="flex justify-between items-center bg-white/5 p-4 rounded-2xl mb-2">
            <div>
                <h4 class="font-bold text-sm">${item.nama}</h4>
                <p class="text-xs text-blue-400">
                    Rp ${(item.harga * item.qty).toLocaleString()}
                </p>
            </div>
            <div class="flex items-center gap-3">
                <button onclick="changeQty(${item.id}, -1)" class="w-8 h-8 bg-white/10 rounded-lg">-</button>
                <span class="font-bold">${item.qty}</span>
                <button onclick="changeQty(${item.id}, 1)" class="w-8 h-8 bg-blue-600 rounded-lg">+</button>
            </div>
        </div>
    `).join('');
}

/* =========================
   4. CART MODAL
========================= */
function toggleCartModal() {
    const modal = document.getElementById('cart-modal');
    const content = document.getElementById('cart-content');

    if (modal.classList.contains('hidden')) {
        modal.classList.remove('hidden');
        renderCartItems();
        setTimeout(() => content.classList.remove('translate-y-full'), 10);
    } else {
        content.classList.add('translate-y-full');
        setTimeout(() => modal.classList.add('hidden'), 300);
    }
}

/* =========================
   5. CHECKOUT (FIXED)
========================= */
async function checkout(meja, nama) {
    if (cart.length === 0) return;

    const total_harga = cart.reduce((s, i) => s + (i.harga * i.qty), 0);

    try {
        const res = await fetch('/api/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                meja,
                nama_pelanggan: nama,
                items: cart,
                total_harga
            })
        });

        const result = await res.json();

        if (result.success) {
            // 🔑 SIMPAN ID PESANAN
            localStorage.setItem('last_order_id', result.id);

            Swal.fire({
                title: 'PESANAN TERKIRIM!',
                text: `Halo ${nama}, pesanan Meja ${meja} sedang disiapkan.`,
                icon: 'success',
                confirmButtonColor: '#2563eb'
            });

            cart = [];
            updateUI();

            const modal = document.getElementById('cart-modal');
            if (modal && !modal.classList.contains('hidden')) toggleCartModal();
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
}

/* =========================
   6. SEARCH & FILTER
========================= */
function handleSearch() {
    const keyword = document.getElementById('search-input').value.toLowerCase();
    renderMenu(allMenuItems.filter(item =>
        item.nama.toLowerCase().includes(keyword) ||
        item.kategori.toLowerCase().includes(keyword)
    ));
}

function filterAction(category, btn) {
    document.querySelectorAll('.category-btn').forEach(b => {
        b.classList.remove('active-category');
        b.classList.add('glass');
    });

    btn.classList.add('active-category');
    btn.classList.remove('glass');

    renderMenu(category === 'All'
        ? allMenuItems
        : allMenuItems.filter(i => i.kategori === category)
    );
}

/* =========================
   7. SOCKET NOTIFICATION
========================= */
socket.on('pesanan_siap', (data) => {
    const myOrderId = localStorage.getItem('last_order_id');

    if (myOrderId && Number(data.id) === Number(myOrderId)) {
        Swal.fire({
            title: 'PESANAN DIANTAR 🚀',
            text: 'Pesananmu sudah selesai dan sedang diantar ke mejamu.',
            icon: 'success',
            timer: 8000,
            confirmButtonColor: '#2563eb'
        });

        localStorage.removeItem('last_order_id');
    }
});

/* ========================= */
document.addEventListener('DOMContentLoaded', fetchMenu);
