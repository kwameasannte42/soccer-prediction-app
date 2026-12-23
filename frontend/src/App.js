import React from 'react';
import PredictionForm from './components/PredictionForm';
import './App.css';

const App = () => {
  return (
    <div className="app-container">
      <h1>Soccer Prediction App</h1>
      <PredictionForm />
      <footer className="credits">
        Data: <a href="https://github.com/oladeeayo/open-matchday">open-matchday</a> and{' '}
        <a href="https://github.com/datasets/football-datasets">football-datasets</a>{' '}
        (football-data.co.uk). Predictions are estimates, not betting advice.
      </footer>
    </div>
  );
};

export default App;
