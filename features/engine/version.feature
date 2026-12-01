# language: it
Funzionalità: Versione del motore
  Chi sviluppa topictoast chiede al motore la sua versione per sapere quale build sta usando.

  Scenario: il motore stampa la versione del workspace
    Dato il bus e il database avviati
    Quando chiedo al motore la sua versione
    Allora il motore stampa la versione del workspace ed esce con codice 0
