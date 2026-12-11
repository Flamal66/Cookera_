import { useState } from 'react';
import './StockNav.css'

function StockNav({active, setActive}) {
    

    return (
        <div className="buttons-stock-nav">
            <button
                className={active === "Tous" ? 'active' : ''}
                onClick={() => setActive("Tous")}>
                <p>Tous</p>
            </button>
            <button
                className={active === "frais" ? 'active' : ''}
                onClick={() => setActive("frais")}>
                <p>Frais</p>
            </button>
            <button
                className={active === "sec" ? 'active' : ''}
                onClick={() => setActive("sec")}>
                <p>Sec</p>
            </button>
            <button
                className={active === "surg" ? 'active' : ''}
                onClick={() => setActive("surg")}>
                <p>Surg</p>
            </button>
        </div>
    )
}

export default StockNav;