// Desktop protocol probe with real HTTP. Only engine-independent SDK headers are used.
#include "OasisMath.h"
#include "OasisVisitInput.h"
#include <windows.h>
#include <winhttp.h>
#include <winrt/Windows.Data.Json.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <string>
#include <stdexcept>
#include <iostream>
#pragma comment(lib,"winhttp.lib")
#pragma comment(lib,"windowsapp.lib")
using namespace winrt;
using namespace Windows::Data::Json;

struct Handle {
    HINTERNET h;
    Handle(HINTERNET p):h(p){if(!p)throw std::runtime_error("WinHTTP");}
    ~Handle(){WinHttpCloseHandle(h);}
    operator HINTERNET() const{return h;}
};
void require(bool ok){ if(!ok)throw std::runtime_error("HTTP or protocol error"); }
int main(int argc,char** argv) try {
    init_apartment();
    require(argc==2);
    Handle api=WinHttpOpen(L"OASIS Native Probe",WINHTTP_ACCESS_TYPE_NO_PROXY,nullptr,nullptr,0);
    WinHttpSetTimeouts(api,3000,3000,3000,3000);
    Handle host=WinHttpConnect(api,L"127.0.0.1",static_cast<INTERNET_PORT>(std::stoi(argv[1])),0);
    auto post=[&](const JsonObject& body){
        Handle request=WinHttpOpenRequest(host,L"POST",L"/v2/spatial",nullptr,nullptr,nullptr,0);
        DWORD policy=WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        WinHttpSetOption(request,WINHTTP_OPTION_REDIRECT_POLICY,&policy,sizeof(policy));
        auto bytes=to_string(body.Stringify());
        DWORD n=static_cast<DWORD>(bytes.size());
        require(WinHttpSendRequest(request,L"Content-Type: application/json\r\n",DWORD(-1),bytes.data(),n,n,0));
        require(WinHttpReceiveResponse(request,nullptr));
        std::string reply;
        char buf[8192];DWORD available;
        do {
            require(WinHttpReadData(request,buf,sizeof(buf),&available));
            reply.append(buf,available);
        } while(available);
        return JsonObject::Parse(to_hstring(reply));
    };
    JsonObject state;
    hstring session;
    int seq=0;
    auto send=[&](const hstring& op,bool forward=false){
        JsonObject body;
        body.SetNamedValue(L"version",JsonValue::CreateStringValue(L"oasis-unified/2.0.0"));
        body.SetNamedValue(L"op",JsonValue::CreateStringValue(op));
        if(op==L"enter")body.SetNamedValue(L"level",JsonValue::CreateNumberValue(0));
        else{
            body.SetNamedValue(L"session",JsonValue::CreateStringValue(session));
            if(op!=L"leave"){
                auto dir=OasisVisitInput::Move(0,forward?1:0,0);
                auto axis=OasisMath::Input(dir.Forward,dir.Right);
                JsonObject actions;
                actions.SetNamedValue(L"x",JsonValue::CreateNumberValue(axis.X));
                actions.SetNamedValue(L"z",JsonValue::CreateNumberValue(axis.Z));
                actions.SetNamedValue(L"yaw",JsonValue::CreateNumberValue(OasisMath::Yaw(1,0)));
                body.SetNamedValue(L"actions",actions);
                body.SetNamedValue(L"seq",JsonValue::CreateNumberValue(++seq));
                body.SetNamedValue(L"frame",state.GetNamedValue(L"frame"));
                body.SetNamedValue(L"known",state.GetNamedValue(L"sceneId"));
                if(op==L"use")body.SetNamedValue(L"door",state.GetNamedValue(L"near"));
            }
        }
        state=post(body);
        require(!state.HasKey(L"error"));
        if(op==L"enter")session=state.GetNamedString(L"session");
        else if(op==L"leave")require(state.GetNamedBoolean(L"left"));
        else require(state.GetNamedNumber(L"seq")==seq);
    };
    auto together=[&](){return state.GetNamedArray(L"peers").Size()==1;};
    auto event=[&](){return state.GetNamedObject(L"native").GetNamedString(L"event");};
    auto wait=[&](auto condition,bool walk=false){
        for(int i=0;i<180;i++){
            if(condition())return;
            Sleep(60);send(L"step",walk);
        }
        throw std::runtime_error("timeout");
    };
    send(L"enter");
    try{
        wait([&](){return together()&&event()==L"blue-light";});
        std::cout<<"CPP_SAW_BLUE"<<std::endl;
        wait([&](){return state.GetNamedString(L"near")==L"crypt";},true);
        send(L"use");
        wait(together);
        send(L"use");
        require(event()==L"amber-light");
        wait([&](){return state.GetNamedString(L"near")==L"ramps";},true);
        send(L"use");
        wait([&](){return together()&&event()==L"blue-light";});
        Sleep(450);
    }catch(...){send(L"leave");throw;}
    send(L"leave");
    std::cout<<"CPP_DIRECT_OK"<<std::endl;
    return 0;
}catch(...){std::cerr<<"native probe failed"<<std::endl;return 1;}
