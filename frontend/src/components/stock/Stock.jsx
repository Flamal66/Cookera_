import './Stock.css'
import StockNav from './StockNav'
import StockGrid from './StockGrid'
import { useState } from 'react'

function Stock({ session }) {
    const [active, setActive] = useState("Tous");
    const [search, setSearch] = useState("");
    return (
        <>
        <div className="stock_header">
            <h2>Mon frigo</h2>
            <input
                type="search"
                name="query"
                placeholder="Rechercher un ingrédient..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
        </div>
        <div className="stock-nav-container">
            <StockNav 
            active={active}
            setActive={setActive}/>
        </div>
        <div className='stock-grid-container'>
            <StockGrid 
            active={active}
            search={search}
            session={session}/>
        </div>
        </>
    )
}

export default Stock;
