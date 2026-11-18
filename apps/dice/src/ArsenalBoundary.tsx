import React from 'react';

// Contém qualquer falha de renderização do Arsenal (lista ou editor)
// para que o restante do Dice (Mesa e Histórico) continue funcionando.
export class ArsenalBoundary extends React.Component<{onReset:()=>void;children:React.ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(this.state.failed)return <div className="empty-state"><strong>Arsenal indisponível neste aparelho.</strong><p>Suas rolagens continuam funcionando em Dados e no Histórico.</p><button onClick={()=>{this.setState({failed:false});this.props.onReset();}}>Voltar ao Arsenal</button></div>;
    return this.props.children;
  }
}
