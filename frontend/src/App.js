import React from 'react';
import './App.css';
import MoMGenerator from './components/MoMGenerator';

function App() {
  return (
    <div className="App">
      <header className="app-header">
        <h1>🤖 Agentic MoM Generator</h1>
        <p>Transform raw meeting notes into professional Minutes of Meeting using AI agents</p>
      </header>
      <main className="app-main">
        <MoMGenerator />
      </main>
    </div>
  );
}

export default App;
